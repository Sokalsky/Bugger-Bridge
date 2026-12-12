import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

export async function localStore(dir) {
  await mkdir(dir, { recursive: true })
  return {
    async read(code) {
      const path = join(dir, code + '.json')
      try { return JSON.parse(await readFile(path, 'utf8')) }
      catch (e) { if (e.code !== 'ENOENT') throw e }
    },
    async save(table) {
      const path = join(dir, table.code + '.json')
      await writeFile(path + '.tmp', JSON.stringify(table), { mode: 0o600 })
      await rename(path + '.tmp', path)
    }
  }
}

export async function postgresStore(pool) {
  // JSON (not JSONB) preserves the insertion order of bids used by bot search.
  await pool.query(`CREATE TABLE IF NOT EXISTS bb_online_rooms_v1 (
    code text PRIMARY KEY, revision integer NOT NULL, state json NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`)
  return {
    async read(code) {
      return (await pool.query('SELECT state FROM bb_online_rooms_v1 WHERE code=$1', [code])).rows[0]?.state
    },
    async save(table) {
      const args = [table.code, table.revision, JSON.stringify(table)]
      const result = await pool.query(table.revision === 1
        ? 'INSERT INTO bb_online_rooms_v1(code, revision, state) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING revision'
        : 'UPDATE bb_online_rooms_v1 SET revision=$2, state=$3, updated_at=now() WHERE code=$1 AND revision=$2-1 RETURNING revision', args)
      if (!result.rows.length) throw new Error('Room changed before save')
    }
  }
}
