/**
 * The schema, applied by the app itself: `./app migrate` runs where the
 * repository is not, so the SQL travels inside the build and is handed to
 * Drizzle's migrator here, the way drizzle-kit would read it from drizzle/.
 * The same record table as drizzle-kit, so either one can migrate.
 */
import { createHash } from 'node:crypto'
import { SQL } from 'bun'
import { drizzle } from 'drizzle-orm/bun-sql'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import { formatToMillis } from 'drizzle-orm/migrator.utils'
import { migrate } from 'drizzle-orm/pg-core/async/session'

/** One folder drizzle-kit generated: its name and its migration.sql. */
export type Migration = { name: string; sql: string }

/** Every folder in drizzle/, as the build put them in. */
export function builtMigrations(): Migration[] {
  const files = import.meta.glob<string>('../../drizzle/*/migration.sql', {
    query: '?raw',
    import: 'default',
    eager: true,
  })
  return Object.entries(files).map(([path, sql]) => ({ name: path.split('/').at(-2)!, sql }))
}

function toMeta(list: Migration[]): MigrationMeta[] {
  return [...list]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(({ name, sql }) => ({
      name,
      sql: sql.split('--> statement-breakpoint'),
      bps: true,
      folderMillis: formatToMillis(name.slice(0, 14)),
      hash: createHash('sha256').update(sql).digest('hex'),
    }))
}

/** Applies what is pending, in one transaction. */
export async function applyMigrations(url: string, list: Migration[]): Promise<void> {
  if (list.length === 0) throw new Error('no migrations in the build')
  const db = drizzle({ client: new SQL({ url, max: 1 }) })
  try {
    await migrate(toMeta(list), db, {
      migrationsFolder: '(in the build)',
      migrationsSchema: 'public',
      migrationsTable: '__drizzle_migrations',
    })
  } finally {
    await db.$client.close()
  }
}
