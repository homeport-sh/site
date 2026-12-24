import { and, eq, notExists, sql } from 'drizzle-orm'
import { refuse } from '@rsc-kit/core/action'
import { database } from '@/db'
import { images, pages, settings } from '@/db/schema'
import { bucket, hasBucket } from './storage'

/** A page that shows the image: its address is somewhere in the page's blocks, or it is its share card. */
const shows = sql`(position(${images.url} in ${pages.content}::text) > 0 or ${pages.shareImage} = ${images.url})`
/** The site's logo, favicon or share card. */
const inSettings = sql`${images.url} in (${settings.logo}, ${settings.favicon}, ${settings.shareImage})`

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
