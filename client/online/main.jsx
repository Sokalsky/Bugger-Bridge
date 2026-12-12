import React from 'react'
import { createRoot } from 'react-dom/client'
import { io } from 'socket.io-client'
import App, { read, write } from './App.jsx'

const token = read('seat') || Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, '0')).join('')
write('seat', token)
const socket = io(import.meta.env.VITE_BB_ONLINE_SERVER || location.origin, { auth: { token }, autoConnect: false })

function connect({ update, error, left, status, reconnect }) {
  socket.on('state', update)
  socket.on('left', left)
  socket.on('notice', error)
  socket.on('connect', () => { status(''); reconnect() })
  socket.on('disconnect', () => status('Reconnecting to the table…'))
  socket.on('connect_error', () => status('Server unavailable. Reconnecting…'))
  socket.connect()
  return {
    home() { socket.emit('home') },
    send(payload) {
      return new Promise(resolve => {
        if (!socket.connected) return resolve('Waiting for a connection.')
        socket.timeout(10000).emit('action', payload, (timeout, msg) =>
          resolve(timeout ? 'No response yet. Check your connection.' : msg))
      })
    },
  }
}
createRoot(document.getElementById('root')).render(
  <App connect={connect} scorekeeper={import.meta.env.VITE_BB_SCOREKEEPER_URL} />
)
