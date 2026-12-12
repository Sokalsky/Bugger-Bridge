import express from 'express'
import { createServer } from 'node:http'
import { createHash, randomBytes, randomInt } from 'node:crypto'
import { Server } from 'socket.io'
import { newTable, sit, advance, botTurn, actBot, view } from './table.js'
import { loadModel } from './bots/nn/load.js'

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const newCode = () => Array.from({ length: 6 }, () => alphabet[randomInt(alphabet.length)]).join('')
const identify = key => createHash('sha256').update(key).digest('hex')
const tableCode = /^[A-Z0-9]{6}$/

export function createOnlineServer({ store, assets, origin, delay = 475 }) {
  const app = express()
  if (assets) app.use(express.static(assets))
  app.get('/health', (_, res) => res.json({ ok: true }))
  const http = createServer(app)
  // Keep the existing lobby usable while the custom domain comes online.
  const origins = origin ? [origin, 'https://play.buggerbridge.com'] : false
  const io = new Server(http, { cors: { origin: origins }, maxHttpBufferSize: 8192 })
  let model
  try { model = loadModel() } catch { console.warn('Model unavailable. Using search.') }
  const rooms = new Map()
  const queue = new Map()
  const timers = new Map()
  // Each table has one writer. Persist a draft before publishing it to clients.
  function enqueue(code, run) {
    const task = (queue.get(code) || Promise.resolve()).then(run)
    const tail = task.catch(() => {})
    queue.set(code, tail)
    tail.then(() => { if (queue.get(code) === tail) queue.delete(code) })
    return task
  }
  function broadcast(room) {
    for (const sid of io.sockets.adapter.rooms.get(room.code) || []) {
      const socket = io.sockets.sockets.get(sid)
      if (socket?.data.code === room.code && room.seats.some(s => s.key === socket.data.key)) {
        socket.emit('state', view(room, socket.data.key))
      }
    }
  }
  async function commit(room) {
    room.revision++
    try { await store.save(room) }
    catch (error) {
      console.error('Room save failed', error.code || error.name)
      throw new Error('Could not save the move. Please retry.')
    }
    rooms.set(room.code, room)
  }
  function schedule(room) {
    const { code, revision } = room
    clearTimeout(timers.get(code))
    timers.delete(code)
    const id = botTurn(room)
    if (!id) return
    const timer = setTimeout(() => {
      timers.delete(code)
      enqueue(code, async () => {
        const current = rooms.get(code)
        if (current?.revision !== revision || botTurn(current) !== id) return
        const draft = structuredClone(current)
        actBot(draft, model)
        await commit(draft)
        broadcast(draft)
        schedule(draft)
      }).catch(() => io.to(code).emit('notice', 'Bot move delayed. Retrying…'))
    }, delay + Math.max(0, (room.revealUntil || 0) - Date.now()))
    timers.set(code, timer)
  }
  const watchdog = setInterval(() => {
    for (const [code, room] of rooms) {
      if (queue.has(code) || timers.has(code)) continue
      if (!io.sockets.adapter.rooms.has(code)) rooms.delete(code) // memory only
      else if (botTurn(room)) schedule(room)
    }
  }, 5000)
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token
    if (typeof token !== 'string' || !/^[a-f0-9]{48}$/.test(token)) return next(new Error('Missing session'))
    socket.data.key = identify(token)
    next()
  })
  io.on('connection', socket => {
    function detach() {
      if (socket.data.code) socket.leave(socket.data.code)
      socket.data.code = null
    }
    socket.on('home', detach)
    socket.on('action', (message, reply) => {
      if (!message || typeof reply !== 'function') return
      const { action, value, name, size, min, max, revision } = message
      const create = action === 'create' || action === 'quick'
      const code = create ? newCode() : message.code
      if (typeof code !== 'string' || !tableCode.test(code)) return reply('Enter a six-character room code.')
      const key = socket.data.key
      enqueue(code, async () => {
        const saved = rooms.get(code) || await store.read(code)
        if (create && saved) throw new Error('Code taken. Try again.')
        if (!create && !saved) throw new Error('Room not found. Check your code.')
        const room = create ? newTable(code, size, max, min) : structuredClone(saved)
        let changed = false
        const player = room.seats.find(p => p.key === key)
        if (create || action === 'join') {
          if (!player) {
            const id = 'seat-' + randomBytes(10).toString('hex')
            sit(room, key, name, id)
            if (action === 'quick') advance(room, id, 'deal')
            changed = true
          }
        } else if (action === 'resume') {
          if (!player) throw new Error('This browser does not have a seat in that room.')
        } else {
          if (!player || socket.data.code !== code) throw new Error('Rejoin your table first.')
          if (room.revision !== revision) {
            socket.emit('state', view(room, key))
            throw new Error('The table changed. Check your turn.')
          }
          advance(room, player.id, action, value)
          changed = true
        }
        if (changed) await commit(room)
        else rooms.set(code, room)
        if (action === 'leave') {
          detach()
          socket.emit('left', code)
        } else if (socket.connected && socket.data.code !== code) {
          detach()
          socket.data.code = code
          socket.join(code)
        }
        broadcast(room)
        if (!timers.has(code) || changed) schedule(room)
        reply(null)
      }).catch(err => reply(err.code ? 'Room unavailable. Please retry.' : err.message))
    })
  })
  return {
    http, modelVersion: model?.version,
    async stop() {
      clearInterval(watchdog)
      await io.close()
      await Promise.all(queue.values())
      timers.forEach(clearTimeout)
    }
  }
}
