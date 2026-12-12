import React from 'react'

const suits = {
  Spades: 'M50 3C42 19 9 33 9 57C9 80 36 87 47 68Q46 84 31 94H69Q54 84 53 68C64 87 91 80 91 57C91 33 58 19 50 3Z',
  Hearts: 'M50 95C42 80 5 58 5 33C5 6 34 0 50 23C66 0 95 6 95 33C95 58 58 80 50 95Z',
  Diamonds: 'M50 2Q68 31 89 50Q68 69 50 98Q32 69 11 50Q32 31 50 2Z',
  Clubs: 'M45 68C36 91 5 82 5 59C5 42 21 34 34 40A22 22 0 1 1 66 40C79 34 95 42 95 59C95 82 64 91 55 68Q54 82 69 94H31Q46 82 45 68Z'
}
export function Pip({ suit, size = 20 }) {
  return suits[suit] ? <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true"><path d={suits[suit]} fill="currentColor"/></svg> : <b>NT</b>
}
export const red = suit => ['Hearts','Diamonds'].includes(suit)
export const keyOf = card => card.rank + card.suit

export function Face({ card, hero }) {
  const { rank, suit } = card
  return <span className={'face ' + (red(suit) ? 'red' : '')}>
    {[0,1].map(i => <span className="corner" key={i}>{rank}<Pip size="0.79em" suit={suit}/></span>)}
    <span className="pips"><Pip suit={suit} size="100%"/></span>
    {hero && <svg className="inlay" viewBox="0 0 100 140" aria-hidden="true">
      <rect x="4" y="4" width="92" height="132" rx="4" stroke="currentColor" opacity=".42" fill="none" strokeWidth=".6"/>
      <path d="M28 26H44L50 20L56 26H72M28 114H44L50 120L56 114H72" stroke="currentColor" strokeWidth="1" fill="none"/>
      <path d="M50 29l3 4 -3 4 -3 -4zM50 103l3 4 -3 4 -3 -4z" fill="currentColor"/>
    </svg>}
  </span>
}

export function Fan() {
  return <div className="fan" aria-hidden="true">
    <svg className="sun" viewBox="0 0 440 300">
      {[116,122,150].map(r=><circle key={r} cx="220" cy="165" r={r} fill="none" stroke="currentColor" strokeDasharray={r===150?'1 6':'none'} opacity=".45"/>)}
      {Array.from({length:60},(_,i)=><path key={i} d={i%3 ? 'M220 23v9' : 'M220 16v17'} transform={'rotate('+i*6+' 220 165)'} stroke="currentColor" opacity=".42"/>)}
      {[[60,86,1],[351,52,.8],[405,159,.65],[123,39,.55],[30,200,.5],[373,248,.8]].map(([x,y,k])=>
        <path key={x} transform={'translate('+x+' '+y+') scale('+k+')'} fill="currentColor" d="M0 -13Q1 -1 10 0Q1 1 0 13Q-1 1 -10 0Q-1 -1 0 -13"/>)}
    </svg>
    {['Clubs','Diamonds','Spades','Hearts'].map((suit,i)=>
      <div key={i} className="ace" style={{'--turn': (-30+i*20)+'deg'}}><Face hero card={{rank:'A',suit}}/></div>)}
  </div>
}
