import { BuggerGame } from './core/rules.js'
import { chooseBotBid, chooseBotCard } from './bots/index.js'

const botNames = ['Ada', 'Jasper', 'Ruby', 'Otis', 'Pearl', 'Finn', 'Mae', 'Leon']
function check(ok, message) {
  if (!ok) throw new Error(message)
}

export function newTable(code, size, max, min) {
  check([3, 4].includes(size), 'Choose three or four seats.')
  check(Number.isInteger(max) && max <= Math.floor(52 / size) &&
    Number.isInteger(min) && min >= 1 && min < max, 'Check the hand sizes.')
  return { code, size, max, min, seats: [], revision: 0, game: null }
}

export function sit(table, key, name, id) {
  check(!table.game, 'This game has already started.')
  check(table.seats.length < table.size, 'This table is full.')
  name = typeof name === 'string' ? name.trim() : ''
  check(name.length && name.length <= 18, 'Use a name of 1–18 characters.')
  check(!table.seats.some(p => p.name.toLowerCase() === name.toLowerCase()), 'That name is taken at this table.')
  table.seats.push({ id, name, key, isAI: false, ready: !table.seats.length })
}

function addBot(table) {
  check(table.seats.length < table.size, 'All seats are taken.')
  const name = botNames.find(n => !table.seats.some(s => s.name.toLowerCase() === n.toLowerCase()))
  table.seats.push({ id: 'bot-' + name, name, ready: true, isAI: true })
}

export function advance(table, id, action, value, now = Date.now()) {
  const seat = table.seats.find(s => s.id === id)
  check(seat, 'Join the table first.')
  const host = table.seats[0] === seat
  if (!table.game) {
    if (action === 'ready' && !host) { seat.ready = !seat.ready; return }
    if (action === 'leave' && !host) {
      table.seats = table.seats.filter(s => s.id !== id)
      return
    }
    check(host, 'Only the host can do that.')
    if (action === 'add') return addBot(table)
    if (action === 'remove') {
      table.seats = table.seats.filter(s => s.id !== value || !s.isAI)
      return
    }
    check(action === 'deal', 'Choose a lobby action.')
    check(table.seats.every(s => s.ready), 'Wait for everyone to be ready.')
    while (table.seats.length < table.size) addBot(table)
    const game = new BuggerGame(table.seats)
    const down = Array.from({ length: table.max - table.min }, (_, i) => table.max - i)
    game.roundSequence = [...down, ...Array(table.size).fill(table.min), ...down.reverse()]
    game.startRound()
    table.game = game.toJSON()
    return
  }
  const game = BuggerGame.fromJSON(table.game)
  check(now >= (table.revealUntil || 0), 'Wait for the trick to finish.')
  let result
  if (action === 'next' && host) result = game.nextRound()
  else if (action === 'bid') result = game.placeBid(id, value)
  else if (action === 'card') result = game.playCard(id, value)
  else throw new Error('That action is unavailable.')
  check(result.ok, result.error)
  table.revealUntil = result.trickComplete ? now + 1450 : 0
  table.game = game.toJSON()
}

export function botTurn(table) {
  if (!table.game) return null
  const game = BuggerGame.fromJSON(table.game)
  return game.player(game.toAct)?.isAI ? game.toAct : null
}

export function actBot(table, model) {
  const game = BuggerGame.fromJSON(table.game)
  const id = game.toAct
  check(game.player(id)?.isAI, 'Human turn.')
  const bidding = game.phase === 'bidding'
  let move
  try {
    move = bidding ? chooseBotBid(game, id) : chooseBotCard(game, id, { model })
  } catch {
    move = bidding ? game.allowedBids(id)[0] : game.legalCardsFor(id)[0]
  }
  advance(table, id, bidding ? 'bid' : 'card', move)
}

export function view(table, key) {
  const me = table.seats.find(s => !s.isAI && s.key === key)
  check(me, 'Your seat could not be found.')
  const game = table.game && BuggerGame.fromJSON(table.game)
  return {
    code: table.code, size: table.size, max: table.max, min: table.min,
    revision: table.revision, me: me.id, host: table.seats[0].id,
    revealMs: Math.max(0, (table.revealUntil || 0) - Date.now()),
    phase: 'lobby', players: table.seats.map(({ id, name, isAI, ready }) => ({ id, name, isAI, ready })),
    ...game?.viewFor(me.id),
    winners: game?.phase === 'gameOver' ? game.winners() : [],
  }
}
