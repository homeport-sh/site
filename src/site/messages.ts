import { url } from '@rsc-kit/core/request'
import { database } from '@/db'
import { messages } from '@/db/schema'
import { env } from '@/env'

/** Keeps what a visitor sent with a contact form, for the admin's Messages, and tells the site's owners. */
export async function keep({ name, email, message }: { name: string; email: string; message: string }): Promise<void> {
  const kept = { name: name.trim(), email: email.trim().toLowerCase(), message: message.trim(), page: await sentFrom() }
  await database().insert(messages).values(kept)
  await tell(kept)
}

/** The page the form was sent from, without its query: /contact. */
async function sentFrom(): Promise<string> {
  const at = await url()
  return at ? new URL(at).pathname : ''
}

/**
 * Emails the site's owners, through homeport (HOMEPORT_NOTIFY_URL), with the
 * visitor to reply to. Never throws: the message is kept either way.
 */
async function tell({ name, email, message, page }: typeof messages.$inferInsert): Promise<void> {
  if (!env.HOMEPORT_NOTIFY_URL) return
  try {
    await fetch(env.HOMEPORT_NOTIFY_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        subject: `New message from ${name}`.slice(0, 150),
        text: `${message}\n\nFrom ${name} (${email})${page ? `, on ${page}` : ''}`.slice(0, 5000),
        reply_to: email,
      }),
      signal: AbortSignal.timeout(3000),
    })
  } catch {
    // it's in the admin's Messages all the same
  }
}
