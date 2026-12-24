import type { Content } from '@/blocks/spec'
import { database } from '@/db'
import { facts, pages, settings } from '@/db/schema'
import { env } from '@/env'
import { contactPage, layouts } from './layouts'
import { HOME } from './pages'

/**
 * The pages a new app opens with: the home page, and for a business its
 * contact page and a menu to both. Only when there has never been a page: an
 * owner who deleted theirs does not get it back on the next release.
 */
export async function firstPage(): Promise<void> {
  const db = database()
  try {
    await db.transaction(async (tx) => {
      const made = await tx.insert(facts).values({ name: 'first-page' }).onConflictDoNothing().returning()
      if (made.length === 0) return
      const make = async (slug: string, title: string, description: string, content: Content) =>
        (await tx.insert(pages).values({ slug, title, description, published: true, content }).onConflictDoNothing({ target: pages.slug }).returning({ id: pages.id }))[0]

      const home = await make(HOME, env.SITE_TITLE, env.SITE_TAGLINE ?? '', layouts[env.SITE_LAYOUT].content(env.SITE_TITLE, env.SITE_TAGLINE))
      if (env.SITE_LAYOUT !== 'business') return
      const contact = await make('contact', 'Contact', '', contactPage())
      if (!home || !contact) return
      const menu = [
        { label: 'Home', to: home.id },
        { label: 'Contact', to: contact.id },
      ]
      await tx.insert(settings).values({ id: 'site', name: env.SITE_TITLE, menu }).onConflictDoNothing()
    })
  } finally {
    await db.$client.close()
  }
}
