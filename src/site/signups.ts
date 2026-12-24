import { database } from '@/db'
import { signups } from '@/db/schema'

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
