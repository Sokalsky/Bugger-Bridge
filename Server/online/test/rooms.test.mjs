import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { io } from 'socket.io-client'
import { createOnlineServer } from '../server.js'
import { newTable, sit, advance, view } from '../table.js'

test('socket polling accepts the original lobby and the play subdomain only', async () => {
  const original = 'https://lobby.example.com'
  const server = createOnlineServer({ origin: original })
  server.http.listen(0, '127.0.0.1')
  await once(server.http, 'listening')
  try {
    const url = 'http://127.0.0.1:' + server.http.address().port + '/socket.io/?EIO=4&transport=polling'
    for (const origin of [original, 'https://play.buggerbridge.com', 'https://www.buggerbridge.com']) {
      const response = await fetch(url, { headers: { Origin: origin } })
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('access-control-allow-origin'),
        origin === 'https://www.buggerbridge.com' ? null : origin)
      await response.text()
    }
  } finally {
    await server.stop()
  }
})

test('custom deals rotate all seats at the minimum and hide other hands', () => {
  const room = newTable('WXYZ23', 3, 15, 3)
  sit(room, 'secret-a', 'Max', 'a')
  sit(room, 'secret-b', 'Sam', 'b')
  assert.throws(() => advance(room, 'b', 'deal'), /host/)
  assert.throws(() => advance(room, 'a', 'deal'), /ready/)
  advance(room, 'b', 'ready')
  advance(room, 'a', 'deal')
  assert.equal(room.game.roundSequence.length, 27)
  assert.deepEqual(room.game.roundSequence.slice(11,16), [4,3,3,3,4])
  const publicState = view(room,'secret-a')
  assert.equal(publicState.myHand.length,15)
  assert.ok(!JSON.stringify(publicState).includes('secret-'))
  assert.ok(!('hands' in publicState || 'buried' in publicState))
  assert.throws(()=>view(room, 'outsider'))
  assert.throws(()=>advance(room, 'a', 'bid', 1), /turn/)
})

test('socket identity, stale moves, bot recovery after restart and private hands', {timeout:20000}, async () => {
  const db = new Map()
  let fail = false
  const store = {
    read: async code => structuredClone(db.get(code)),
    save: async room => {
      if (fail) throw new Error('Simulated unavailable store')
      db.set(room.code, structuredClone(room))
    }
  }
  let server
  const clients = []
  async function launch(delay) {
    server = createOnlineServer({store,delay})
    server.http.listen(0, '127.0.0.1')
    await once(server.http, 'listening')
    assert.equal(server.modelVersion,'gen3')
  }
  async function join(letter) {
    const socket=io('http://127.0.0.1:' + server.http.address().port, {
      auth:{token:letter.repeat(48)}, transports:['websocket'], reconnection:false
    })
    clients.push(socket)
    const client={
      socket,
      send: (action, data={})=>socket.timeout(4000).emitWithAck('action', {
        code:client.state?.code, revision:client.state?.revision, action, ...data
      })
    }
    socket.on('state',state=>{client.state=state})
    await once(socket,'connect')
    return client
  }
  try {
    await launch(60000)
    const a = await join('a'), b = await join('b')
    assert.equal(await a.send('create',{name:'Lee',size:3,max:2,min:1}),null)
    const code = a.state.code
    const sync = once(a.socket,'state')
    assert.equal(await b.send('join',{code,name:'Jo'}),null)
    await sync
    const ready = once(a.socket,'state')
    assert.equal(await b.send('ready'),null)
    await ready
    const dealt=once(b.socket,'state')
    await a.send('deal')
    await dealt
    assert.equal(a.state.myHand.length,2)
    assert.equal(b.state.myHand.length,2)
    assert.equal(a.state.currentBidder,b.state.me)
    assert.match(await a.send('bid',{value:0,playerId:b.state.me}),/turn/)
    const revision=b.state.revision
    fail=true
    assert.match(await b.send('bid',{value:0}),/save/)
    assert.equal(db.get(code).revision,revision)
    fail=false
    const hand=structuredClone(b.state.myHand)
    assert.equal(await b.send('bid',{value:0}),null)
    assert.match(await b.send('bid',{value:0,revision}),/changed/)
    await server.stop()
    await launch(50)
    const again=await join('b')
    const stranger=await join('c')
    assert.match(await stranger.send('resume',{code}),/seat/)
    assert.equal(await again.send('resume',{code}),null)
    assert.deepEqual(again.state.myHand,hand)
    await once(again.socket,'state')
    assert.equal(again.state.currentBidder,a.state.me)
    assert.equal(Object.keys(again.state.bids).length,2)
    const host=await join('a')
    await host.send('resume',{code})
    assert.deepEqual(host.state.myHand,a.state.myHand)
    assert.equal(await host.send('bid',{value:host.state.allowedBids[0]}),null)
    assert.equal(host.state.currentPlayer,again.state.me)
  } finally {
    clients.forEach(socket=>socket.disconnect())
    await server.stop()
  }
})
