import { and, eq, notExists, sql } from 'drizzle-orm'
import { refuse } from '@rsc-kit/core/action'
import { database } from '@/db'
import { images, lookWaiting, pages, settings, waiting } from '@/db/schema'
import { bucket, hasBucket } from './storage'

/**
 * A page that shows the image: its address is somewhere in the page's blocks
 * or in changes to it that wait, or it is its share card. Earlier versions
 * don't hold on to it: one brought back shows a gap there.
 */
const shows = sql`(position(${images.url} in ${pages.content}::text) > 0 or ${pages.shareImage} = ${images.url}
  or exists (select 1 from ${waiting} where ${waiting.pageId} = ${pages.id} and position(${images.url} in ${waiting.draft}::text) > 0))`
/** The site's logo, favicon or share card, or somewhere in changes to the settings that wait. */
const inSettings = sql`(${images.url} in (${settings.logo}, ${settings.favicon}, ${settings.shareImage})
  or exists (select 1 from ${lookWaiting} where position(${images.url} in ${lookWaiting.look}::text) > 0))`

/** Deletes an image and its file, unless a page or the site's settings still use it, draft or not. */
export async function deleteImage(id: string): Promise<void> {
  const db = database()
  const [gone] = await db
    .delete(images)
    .where(
      and(
        eq(images.id, id),
        notExists(db.select({ one: sql`1` }).from(pages).where(shows)),
        notExists(db.select({ one: sql`1` }).from(settings).where(inSettings)),
      ),
    )
    .returning()
  if (gone) {
    if (hasBucket()) await bucket.remove(gone.url)
    return
  }
  const [page] = await db.select({ title: pages.title }).from(images).innerJoin(pages, shows).where(eq(images.id, id)).limit(1)
  if (page) refuse(`“${page.title}” shows this image. Take it off that page first.`)
  const [used] = await db.select({ one: sql`1` }).from(images).innerJoin(settings, inSettings).where(eq(images.id, id)).limit(1)
  if (used) refuse('The site settings use this image. Choose another there first.')
}
