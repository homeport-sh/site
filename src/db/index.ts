import { SQL } from 'bun'
import { drizzle } from 'drizzle-orm/bun-sql'
import { env } from '@/env'

let db: ReturnType<typeof connect> | undefined

function connect() {
  return drizzle({ client: new SQL({ url: env.DATABASE_URL, max: 5 }) })
}

/** The app's one connection pool, opened on first use. */
export function database() {
  return (db ??= connect())
}
