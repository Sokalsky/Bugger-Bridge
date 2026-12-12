import express from 'express'
import { fileURLToPath } from 'node:url'
const app = express()
app.use(express.static(fileURLToPath(new URL('../dist-online/', import.meta.url))))
app.listen(process.env.PORT || 3000)
