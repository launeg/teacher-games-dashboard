// Manage the teacher invite list (who may sign in).
//
//   npm run invite -w @tgd/api -- add dad@example.com "Laura's dad"
//   npm run invite -w @tgd/api -- remove dad@example.com
//   npm run invite -w @tgd/api -- list
//
// Uses DATABASE_URL, or the local Docker database if unset. For a deployed stage, read that
// stage's connection string from Secret Manager (see apps/api/README.md, "Inviting teachers").
import { fileURLToPath } from 'node:url'
import { addInvite, listInvites, removeInvite } from '../auth/invites'
import { LOCAL_DATABASE_URL } from '../config'
import { createDatabase } from '../db/client'
import { runMigrations } from '../db/migrate'
import { createLogger } from '../logger'

const [command, email, note] = process.argv.slice(2)
const url = process.env.DATABASE_URL ?? LOCAL_DATABASE_URL
const where = new URL(url).hostname

if (!command || !['add', 'remove', 'list'].includes(command) || (command !== 'list' && !email)) {
  console.error('Usage: npm run invite -w @tgd/api -- add <email> [note] | remove <email> | list')
  process.exit(2)
}

// The API applies migrations when it starts; do it here too, so this works on a fresh database.
await runMigrations(url, fileURLToPath(new URL('../../drizzle', import.meta.url)), createLogger({ level: 'error' }))
const database = createDatabase(url)
try {
  if (command === 'add') {
    await addInvite(database.db, email!, note)
    console.log(`Invited ${email} (${where}).`)
  } else if (command === 'remove') {
    console.log((await removeInvite(database.db, email!)) ? `Removed ${email} (${where}).` : `${email} was not invited (${where}).`)
  } else {
    const invites = await listInvites(database.db)
    console.log(`${invites.length} invited (${where}):`)
    for (const i of invites) console.log(`  ${i.email}${i.note ? `  (${i.note})` : ''}`)
  }
} finally {
  await database.close()
}
