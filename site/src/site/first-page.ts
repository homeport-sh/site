import { database } from '@/db'
import { facts, pages } from '@/db/schema'
import { env } from '@/env'
import { layouts } from './layouts'
import { HOME } from './pages'

/**
 * The home page a new app opens with. Only when there has never been a page:
 * an owner who deleted theirs does not get it back on the next release.
 */
export async function firstPage(): Promise<void> {
  const db = database()
  try {
    await db.transaction(async (tx) => {
      const made = await tx.insert(facts).values({ name: 'first-page' }).onConflictDoNothing().returning()
      if (made.length === 0) return
      await tx
        .insert(pages)
        .values({
          slug: HOME,
          title: env.SITE_TITLE,
          description: env.SITE_TAGLINE,
          published: true,
          content: layouts[env.SITE_LAYOUT].content(env.SITE_TITLE, env.SITE_TAGLINE),
        })
        .onConflictDoNothing({ target: pages.slug })
    })
  } finally {
    await db.$client.close()
  }
}
