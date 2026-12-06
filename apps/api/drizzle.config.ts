import { defineConfig } from 'drizzle-kit'

// Used by `npm run db:generate -w @tgd/api`: compares src/db/schema.ts with the migrations
// already in drizzle/ and writes the SQL for the difference. It doesn't connect to a database.
export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema.ts',
  out: './drizzle',
  casing: 'snake_case',
})
