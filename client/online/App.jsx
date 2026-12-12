import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, BarChart3, BookOpen, Bot, Check, ChevronRight, Copy, DoorOpen, Plus, UserRound, UsersRound, X, Trophy, ListOrdered, House } from 'lucide-react'
import { Fan, Pip } from './Cards.jsx'
import Table, { Sheet } from './Table.jsx'
import './style.css'

const prefix = 'bb-online-v1:'
const memory = new Map()
export function read(key) {
  try { return JSON.parse(localStorage.getItem(prefix + key)) ?? memory.get(key) }
  catch { return memory.get(key) }
}
export function write(key, value) {
  memory.set(key, value)
  try { localStorage.setItem(prefix + key, JSON.stringify(value)); return true }
  catch { return false }
}
const inviteCode = () => new URLSearchParams(location.search).get('room')
function currentSeat(code) {
  try {
    if (code === undefined) return sessionStorage.getItem(prefix+'current')
    if (code) sessionStorage.setItem(prefix+'current',code)
    else sessionStorage.removeItem(prefix+'current')
  } catch { return null }
}
const tidy = code => code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0,6)
const remembered = () => read('recent') || {}

function Start({ solo, send, busy, recent }) {
  const invite = inviteCode()
  const [name, setName] = useState(read('name') || '')
  const [join, setJoin] = useState(!solo && !!invite)
  const [code, setCode] = useState(tidy(invite || ''))
  const [size, setSize] = useState(4)
  const [length, setLength] = useState('full')
  const [limits, setLimits] = useState([1, 7])
  const top = Math.floor(52 / size)
  const [min, max] = length === 'custom' ? limits : [1, length === 'full' ? top : 5]
  const rounds = (max - min) * 2 + size
  function start(action) {
    const player = name.trim() || 'Guest'
    write('name',player)
    send(action, { name:player, size, min, max, code })
  }
  const active = Object.values(recent).filter(r => !r.finished).sort((a,b) => b.date - a.date)
  return <main className="welcome">
    <div className="identity">
      <Fan/>
      <h1>Bugger <em>Bridge</em></h1>
      <div className="tagline"><i/>Bid it. Make it. <strong>Or get buggered.</strong><i/></div>
    </div>
    <div className="startStack">
      <form className="panel setup" onSubmit={e=>{e.preventDefault(); start(join?'join':'quick')}}>
        <div className="row title"><h2>{join?'Join a room':'Take a seat'}</h2><Pip suit="Spades" size={26}/></div>
        <label>Your name<div className="field"><UserRound/><input maxLength={18} autoComplete="nickname" placeholder="Guest" value={name} onChange={e=>setName(e.target.value)}/></div></label>
        {join ? <>
          <label>Room code<div className="field"><input className="code" placeholder="ABC123" value={code} onChange={e=>setCode(tidy(e.target.value))} required minLength={6}/></div></label>
          <button className="primary" disabled={busy || code.length !== 6}>Join room <ArrowRight/></button>
          <button className="link" type="button" onClick={()=>setJoin(false)}><ArrowLeft/> Back</button>
        </> : <>
          <fieldset><legend>Table size</legend><div className="split">
            {[3,4].map(n => <button type="button" key={n} aria-pressed={n===size} onClick={()=>{setSize(n);setLimits([1,7])}}>
              <UsersRound/>{n} players</button>)}
          </div></fieldset>
          <label>Game length<select value={length} onChange={e=>setLength(e.target.value)}>
            <option value="full">Full game · {(top-1)*2+size} rounds</option>
            <option value="short">Quick game · {8+size} rounds</option>
            <option value="custom">Custom · {rounds} rounds</option>
          </select></label>
          {length==='custom' && <div className="split">
            <label>Min cards<select value={min} onChange={e=>setLimits([+e.target.value,max])}>{Array.from({length:max-1},(_,i)=><option key={i}>{i+1}</option>)}</select></label>
            <label>Max cards<select value={max} onChange={e=>setLimits([min,+e.target.value])}>{Array.from({length:top-min},(_,i)=><option key={i}>{min+1+i}</option>)}</select></label>
          </div>}
          <button className="primary" disabled={busy}><Bot/> Play against bots <ArrowRight/></button>
          {!solo && <><div className="or">Play with friends</div>
            <div className="split"><button disabled={busy} type="button" onClick={()=>start('create')}><Plus/>Create room</button>
              <button type="button" onClick={()=>setJoin(true)}><DoorOpen/>Join room</button></div></>}
        </>}
      </form>
      {active.length>0 && <div className="recent"><h3>Resume a game</h3>
        {active.map(r=><button disabled={busy} key={r.code} onClick={()=>send('resume',{code:r.code})}>
          <span>{r.code} · {r.round ? 'Round '+r.round : 'Lobby'}<small>{r.names}</small></span><ChevronRight/>
        </button>)}
      </div>}
    </div>
  </main>
}

function Lobby({ room, send, busy }) {
  const host = room.host === room.me
  const me = room.players.find(p=>p.id===room.me)
  const [copied,setCopied] = useState('')
  const url = location.origin + '/?room=' + room.code
  return <main className="center"><div className="panel setup lobby">
    <h2>Private table</h2>
    <div className="row ticket">
      <div><small>Room code</small><b>{room.code}</b></div>
      <button onClick={async()=>{try {await navigator.clipboard.writeText(url); setCopied('Copied')} catch {setCopied('Use code')}}}>
        {copied==='Copied'?<Check/>:<Copy/>}{copied || 'Copy invite'}</button>
    </div>
    <div className="row"><strong>{room.size} players</strong><span>{(room.max-room.min)*2+room.size} rounds</span></div>
    <div>{Array.from({length:room.size},(_,i)=>{
      const p = room.players[i]
      return <div className="row chair" key={i}>
        {p ? <><span>{p.isAI?<Bot/>:<UserRound/>}{p.name}{p.id===room.me?' (you)':''}</span>
          {host && p.isAI ? <button className="bare" aria-label={'Remove '+p.name} onClick={()=>send('remove',{value:p.id})}><X/></button> :
          <small>{i===0?'Host':p.ready?'Ready':'Waiting'}</small>}</> :
          <><small>Open seat</small>{host && <button className="bare" onClick={()=>send('add')}><Plus/>Add bot</button>}</>}
      </div>
    })}</div>
    {host ? <><p>Share the code with friends. Bots fill any open seats when you deal.</p>
      <button className="primary" disabled={busy || !room.players.every(p=>p.ready)} onClick={()=>send('deal')}>Deal the cards <ArrowRight/></button></> :
      <><button className="primary" disabled={busy} onClick={()=>send('ready')}>{me.ready?'Ready · Undo':'I’m ready'}</button>
      <button className="link" onClick={()=>send('leave')}>Leave lobby</button></>}
  </div></main>
}

function Rules() {
  return <div className="copy">
    <h3>Make your bid</h3><p>Predict how many tricks you’ll win. Match your bid to earn 10 bonus points, even if you bid zero. Each trick is always worth one point.</p>
    <h3>Mind the dealer</h3><p>Bidding starts left of the dealer. The dealer bids last and can’t make the total equal the number of cards in the round.</p>
    <h3>Follow suit</h3><p>The first bidder leads. Follow the suit led if you can. Otherwise play any card. Highest trump wins, or the highest card in the led suit if nobody trumps. Aces are high. The winner leads next.</p>
    <h3>Watch the trump</h3><p>Spades, Hearts, Diamonds, Clubs, then No Trump. The cycle repeats. Hands shrink to the minimum, everyone deals there once, then hands grow again. Highest score wins and ties share the win.</p>
  </div>
}

function Stats({ recent, open }) {
  const games = Object.values(recent).filter(g=>g.finished).sort((a,b)=>b.date-a.date)
  if (!games.length) return <div className="copy"><Trophy/><p>Finish a game to see your results on this browser. These stats stay separate from the scorekeeper.</p></div>
  const totals = games.reduce((t,g)=>[t[0]+Number(g.won), t[1]+g.hits,t[2]+g.round], [0,0,0])
  return <div className="copy">
    <div className="row totals">{[[games.length,'Games'],[totals[0],'Wins'],[Math.round(100*totals[1]/totals[2])+'%','Bids made']].map(([n,label])=><span key={label}><b>{n}</b>{label}</span>)}</div>
    <h3>Finished on this browser</h3>
    {games.map(g=><button className="row result" key={g.code} onClick={()=>open(g.code)}><span>{g.won?'Win':'Finished'} · {g.points} pts<small>{g.names}</small></span><ChevronRight/></button>)}
  </div>
}

function Modal({ title, close, children }) {
  const ref=useRef()
  useEffect(()=>{ref.current.showModal()},[])
  return <dialog className="panel" ref={ref} onCancel={close} onClick={e=>{if(e.target===ref.current) close()}}>
    <div className="dialogBody"><div className="row"><h2>{title}</h2><button aria-label="Close" className="bare" onClick={close}><X/></button></div>{children}</div>
  </dialog>
}

export default function App({ connect, solo=false, scorekeeper='https://www.buggerbridge.com/' }) {
  const [room,setRoom] = useState(null)
  const [recent,setRecent] = useState(remembered)
  const [modal,setModal] = useState('')
  const [notice,error] = useState('')
  const [status,setStatus] = useState('Connecting…')
  const [busy,setBusy] = useState(false)
  const api = useRef(), current = useRef(null)
  function update(game) {
    current.current=game
    setRoom(game)
    const all=remembered()
    const done=game.phase==='gameOver'
    all[game.code]={ code:game.code, round:game.round, names:game.players.map(p=>p.name).join(', '),
      date:Date.now(), finished:done, won:game.winners.includes(game.me), points:game.scores?.[game.me],
      hits:game.history?.filter(h=>h.bids[game.me]===h.tricksWon[game.me]).length }
    write('recent',all)
    setRecent(all)
    currentSeat(game.code)
  }
  function home() {
    api.current.home()
    current.current=null
    setRoom(null)
    setModal('')
    error('')
    currentSeat(null)
    if(!solo && location.search) history.replaceState(null,'',location.pathname)
    setRecent(remembered())
  }
  async function send(action, options={}) {
    if (busy) return
    setBusy(true)
    error('')
    try {
      const msg = await api.current.send({ action, code:current.current?.code, revision:current.current?.revision, ...options })
      if(msg) error(msg)
    } catch(e) { error(e.message) }
    finally { setBusy(false) }
  }
  useEffect(()=>{
    api.current=connect({update, error, status:setStatus, left(code) {
      const all=remembered()
      delete all[code]
      write('recent',all)
      home()
    }, reconnect() {
      const code=current.current?.code || currentSeat()
      if(code && (current.current || !inviteCode() || code===inviteCode())) send('resume',{code})
    }})
    if(solo && currentSeat()) send('resume',{code:currentSeat()})
  },[])
  useEffect(()=>{
    if(!notice) return
    const t=setTimeout(()=>error(''),5000)
    return ()=>clearTimeout(t)
  },[notice])
  const playing = room && room.phase!=='lobby'
  const props={ room, send, busy:busy || !!status, home }
  return <>
    <header><nav>
      <button className="brand" onClick={home} aria-label="Bugger Bridge home"><Pip suit="Spades" size={26}/>Bugger Bridge</button>
      <span className="badge">{solo?'Solo':'Online'}</span>
      <div className="tools">
        {room && <button aria-label="Home" onClick={home}><House/><span>Home</span></button>}
        <button aria-label="How to play" onClick={()=>setModal('How to play')}><BookOpen/><span>How to play</span></button>
        {playing ? <button aria-label="Scoresheet" onClick={()=>setModal('Scoresheet')}><ListOrdered/><span>Scoresheet</span></button> :
          <button aria-label="My stats" onClick={()=>setModal('My stats')}><BarChart3/><span>My stats</span></button>}
      </div>
    </nav></header>
    {status || notice ? <div role="alert">{status || notice}</div>:null}
    {!room ? <Start {...props} solo={solo} recent={recent}/> : playing ? <Table {...props} key={room.code}/> : <Lobby {...props}/>}
    {!room && <footer><a href={scorekeeper}><ArrowLeft/> Back to scorekeeper</a></footer>}
    {modal && <Modal title={modal} close={()=>setModal('')}>
      {modal==='How to play'?<Rules/>:modal==='My stats'?<Stats recent={recent} open={code=>{setModal('');send('resume',{code})}}/>:playing?<Sheet room={room}/>:null}
    </Modal>}
  </>
}
