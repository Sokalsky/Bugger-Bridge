// Portable single-player build. Private multiplayer only uses the server entry.
import React from 'react'
import { createRoot } from 'react-dom/client'
import App, { read, write } from './App.jsx'
import { newTable, sit, advance, view, botTurn, actBot } from '../../Server/online/table.js'
import { parseModel } from '../../Server/online/bots/nn/model.js'
import weights from '../../Server/online/bots/nn/bb-play-model.json'
const model = parseModel(weights)

function connect({ update, error, status }) {
  let room, timer
  function publish() {
    if (!write('solo-' + room.code, room)) error('Storage unavailable. Keep this window open to finish.')
    update(view(room, 'local'))
    clearTimeout(timer)
    if (botTurn(room)) {
      timer = setTimeout(() => {
        actBot(room, model)
        publish()
      }, 450 + Math.max(0, (room.revealUntil || 0) - Date.now()))
    }
  }
  status('')
  return {
    home() { clearTimeout(timer) },
    async send({ action, name, size, min, max, code, value }) {
      if (action === 'quick') {
        room = newTable(crypto.randomUUID().slice(0, 6).toUpperCase(), size, max, min)
        sit(room, 'local', name, 'me')
        advance(room, 'me', 'deal')
      } else if (action === 'resume') {
        room = read('solo-' + code)
        if (!room) return 'Open this game in the browser where you started it.'
      } else advance(room, 'me', action, value)
      room.revision++
      publish()
    },
  }
}
createRoot(document.getElementById('root')).render(<App connect={connect} solo />)
