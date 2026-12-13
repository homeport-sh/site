import { defineCommand } from '@rsc-kit/core/commands'
import { env } from '@/env'
import { applyMigrations, builtMigrations } from '@/db/migrate'

// homeport runs this before each release goes live (`./app migrate`).
export const description = 'Create or update the database tables'

export default defineCommand(async () => {
  await applyMigrations(env.DATABASE_URL, builtMigrations())
  console.log('Database up to date.')
})
