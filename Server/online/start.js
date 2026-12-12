import { fileURLToPath } from 'node:url'
import pg from 'pg'
import { createOnlineServer } from './server.js'
import { localStore, postgresStore } from './store.js'

const local = process.argv.includes('--preview')
const port = local ? Number(process.env.BB_PREVIEW_PORT || 4178) : Number(process.env.PORT || 4000)
const here = path => fileURLToPath(new URL(path, import.meta.url))
const url = process.env.BB_ONLINE_DATABASE_URL
const origin = process.env.BB_ONLINE_CLIENT_ORIGIN
if (!local && (!url || !origin || url === process.env.DATABASE_URL)) {
  throw new Error('Set a dedicated BB_ONLINE_DATABASE_URL and BB_ONLINE_CLIENT_ORIGIN before starting online play.')
}
const store = local
  ? await localStore(here('../.bb-preview/'))
  : await postgresStore(new pg.Pool({ connectionString: url }))
const server = createOnlineServer({ store, assets: local ? here('../../client/dist-online/') : null, origin: local ? null : origin })
server.http.listen(port, local ? '127.0.0.1' : '0.0.0.0', () => {
  console.log('Bugger Bridge', local ? 'preview at http://127.0.0.1:' + port : 'online on ' + port, server.modelVersion || 'search')
})
