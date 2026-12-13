import { SQL } from 'bun'
import { drizzle } from 'drizzle-orm/bun-sql'
import { env } from '@/env'
import { signups } from './schema'

let db: ReturnType<typeof connect> | undefined

function connect() {
  return drizzle({ client: new SQL({ url: env.DATABASE_URL, max: 5 }) })
}

/** The app's one connection pool, opened on first use. */
export function database() {
  return (db ??= connect())
}

/**
 * Puts an address on the list. Signing up twice is not an error and says
 * nothing different, so the form never tells a stranger who is on it.
 */
export async function join(email: string): Promise<void> {
  await database()
    .insert(signups)
    .values({ email: email.trim().toLowerCase() })
    .onConflictDoNothing({ target: signups.email })
}
