import React, { useEffect, useState } from 'react'
import { ArrowRight, Bot, Trophy, Check, ChevronDown } from 'lucide-react'
import { Face, Pip, red, keyOf } from './Cards.jsx'
import './table.css'

const who = (room,id) => room.players.find(p=>p.id===id)?.name
const playerLabel = (p,room) => p.id === room.me ? 'You' : p.name
const match = (r,id) => r.bids[id] === r.tricksWon[id]

export function Sheet({room}) {
  if (!room.history.length) return <p className="copy">Scores appear here after the first round.</p>
  return <div className="sheet"><p>Each cell shows tricks won / bid and the running score.</p>
    <div className="scroll"><table>
      <thead><tr><th>Round</th>{room.players.map(p=><th key={p.id}>{playerLabel(p,room)}</th>)}</tr></thead>
      <tbody>{room.history.map(h=><tr key={h.round}>
        <th>{h.round} <span className={red(h.trump)?'red':''}><Pip suit={h.trump} size={15}/></span></th>
        {room.players.map(({id})=><td key={id} className={match(h,id)?'hit':''}>
          <small>{h.tricksWon[id]}/{h.bids[id]}</small> {h.scores[id]}
        </td>)}
      </tr>)}</tbody>
    </table></div>
  </div>
}

function Results({room, busy, send, home}) {
  const finished = room.phase==='gameOver'
  const h = room.history.at(-1)
  return <main className="center"><div className="panel summary">
    <div className="eyebrow">Round {room.round} of {room.totalRounds} · {room.trump}</div>
    <h2>{finished ? <><Trophy/> {room.winners.map(id=>who(room,id)).join(' & ')} {room.winners.length===1?'wins!':'tie!'}</> : 'Round complete'}</h2>
    <table><thead><tr><th>Player</th><th>Bid</th><th>Won</th><th>Points</th><th>Total</th></tr></thead>
      <tbody>{[...room.players].sort((a,b)=>h.scores[b.id]-h.scores[a.id]).map(p=>
        <tr key={p.id}><th>{playerLabel(p,room)}</th><td>{h.bids[p.id]}</td><td>{h.tricksWon[p.id]}</td>
          <td className={match(h,p.id)?'hit':''}>+{h.roundScores[p.id]}</td><td><strong>{h.scores[p.id]}</strong></td></tr>
      )}</tbody></table>
    {h.buried.length>0 && <details><summary>Buried cards ({h.buried.length}) <ChevronDown/></summary>
      <div className="buried">{h.buried.map(c=><span key={keyOf(c)} className={red(c.suit)?'red':''}>{c.rank}<Pip size={15} suit={c.suit}/></span>)}</div></details>}
    {finished ? <button className="primary" onClick={home}>Back to tables</button> : room.me===room.host ?
      <button className="primary" disabled={busy} onClick={()=>send('next')}>Deal round {room.round+1} <ArrowRight/></button> :
      <p>Waiting for {who(room,room.host)} to deal…</p>}
  </div></main>
}

function Seat({p,room,active,position}) {
  return <div className={'seat '+position+(active?' active':'')}>
    <div className="seatName">{p.isAI && <Bot/>}<span>{playerLabel(p,room)}</span>
      {room.dealerId===p.id && <b title="Dealer">D</b>}</div>
    <small>{room.scores[p.id]} pts <i/> {room.tricksWon[p.id]}/{room.bids[p.id]??'–'}</small>
  </div>
}

export default function Table(props) {
  const {room:r,busy,send}=props
  const [hold,setHold]=useState(Boolean(r.revealMs))
  const [selected,select]=useState('')
  const [narrow,setNarrow]=useState(()=>matchMedia('(max-width: 540px)').matches)
  useEffect(()=>{
    const query=matchMedia('(max-width: 540px)')
    const resize=()=>setNarrow(query.matches)
    query.addEventListener('change',resize)
    return ()=>query.removeEventListener('change',resize)
  },[])
  useEffect(()=>{
    select('')
    setHold(r.revealMs>0)
    if(r.revealMs) {
      const t=setTimeout(()=>setHold(false), r.revealMs)
      return ()=>clearTimeout(t)
    }
  },[r.revision,r.revealMs])
  const revealing=hold && r.lastTrick
  if (['roundOver','gameOver'].includes(r.phase) && !revealing) return <Results {...props}/>
  const mine=r.players.findIndex(p=>p.id===r.me)
  const positions=r.size===4 ? ['south','west','north','east'] : ['south','west','east']
  const position=id=>positions[(r.players.findIndex(p=>p.id===id)-mine+r.size)%r.size]
  const bidder=r.currentBidder
  const turn=bidder || r.currentPlayer
  const myTurn=!revealing && turn===r.me
  const trick=revealing ? r.lastTrick.trick : r.currentTrick
  const total=Object.values(r.bids).reduce((a,b)=>a+b,0)
  const hook=bidder===r.dealerId && total<=r.cardsThisRound ? r.cardsThisRound-total : null
  const move=myTurn ? (bidder?'Make your bid':trick.length?'Play a card':'You lead') :
    revealing ? who(r,r.lastTrick.winner)+' took the trick' : who(r,turn)+(bidder?' is bidding…':' is playing…')
  const chosen=r.legalCards.find(c=>keyOf(c)===selected)
  const lead=trick[0]?.card.suit
  const mid=Math.ceil(r.myHand.length/2)
  const rows=narrow && r.myHand.length>13 ? [r.myHand.slice(0,mid),r.myHand.slice(mid)] : [r.myHand]
  return <main className="game">
    <div className="info">
      <div><small>Round</small><strong>{r.round} / {r.totalRounds}</strong></div>
      <div><small>Trump</small><strong>{r.trump!=='No Trump' && <Pip size={16} suit={r.trump}/>}{r.trump}</strong></div>
      <div><small>Cards</small><strong>{r.cardsThisRound}</strong></div>
      <div><small>Total bid</small><strong>{total}</strong></div>
    </div>
    <div className="felt">
      <div className="rail"/>
      {r.players.map(p=><Seat key={p.id} p={p} room={r} position={position(p.id)} active={turn===p.id && !revealing}/>)}
      <div className="middle">
        {trick.length===0 && <div className="stamp"><Pip size={42} suit="Spades"/>{bidder?'Bidding':'Trick '+(Object.values(r.tricksWon).reduce((a,b)=>a+b,0)+1)}</div>}
        {trick.map(({playerId,card})=><div key={playerId+keyOf(card)} className={'played '+position(playerId)+(revealing && r.lastTrick.winner===playerId?' taken':'')}><Face card={card}/></div>)}
      </div>
    </div>
    <div className="under"><span>{r.code}</span><span>D = Dealer · Won / Bid</span></div>
    <div className="actionArea">
      <h3 role="status">{move}</h3>
      {myTurn && bidder && <>
        {hook!==null && <small>Dealer rule · You can’t bid {hook}</small>}
        <div className="bids">{r.allowedBids.map(n=>
          <button key={n} disabled={busy} aria-label={'Bid '+n} onClick={()=>send('bid',{value:n})}>{n}</button>)}</div>
      </>}
      {myTurn && !bidder && (chosen ? <button disabled={busy} className="confirm" onClick={()=>send('card',{value:chosen})}><Check/> Play {chosen.rank} of {chosen.suit}</button> :
        <p>{lead && r.legalCards[0]?.suit===lead?'Follow '+lead:'Choose a card from your hand'}</p>)}
      {!myTurn && !revealing && <small>{bidder?'Look over your hand':'Waiting for your turn'}</small>}
    </div>
    {rows.map((cards,row)=><div key={row} className="hand" style={{'--n':cards.length}}>
      {cards.map((c,i)=>{
        const key=keyOf(c)
        const legal=r.legalCards.some(a=>keyOf(a)===key)
        const tilt=i-(cards.length-1)/2
        return <button className={'handCard'+(selected===key?' selected':'')+(myTurn&&!bidder&&!legal?' dim':'')}
          style={{'--tilt':tilt*1.4+'deg','--rise':tilt*tilt*0.44+'px'}}
          key={key} aria-label={c.rank+' of '+c.suit} aria-pressed={selected===key}
          disabled={!legal||!myTurn||busy} onClick={()=>select(key===selected?'':key)}>
          <Face card={c}/>
        </button>
      })}
    </div>)}
  </main>
}
