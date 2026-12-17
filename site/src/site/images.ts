import { and, eq, notExists, sql } from 'drizzle-orm'
import { refuse } from '@rsc-kit/core/action'
import { database } from '@/db'
import { images, pages } from '@/db/schema'
import { bucket, hasBucket } from './storage'

/** A page that shows the image: its address is somewhere in the page's blocks. */
const shows = sql`position(${images.url} in ${pages.content}::text) > 0`

/** Deletes an image and its file, unless a page still shows it, draft or not. */
export async function deleteImage(id: string): Promise<void> {
  const db = database()
  const [gone] = await db
    .delete(images)
    .where(and(eq(images.id, id), notExists(db.select({ one: sql`1` }).from(pages).where(shows))))
    .returning()
  if (gone) {
    if (hasBucket()) await bucket.remove(gone.url)
    return
  }
  const [page] = await db.select({ title: pages.title }).from(images).innerJoin(pages, shows).where(eq(images.id, id)).limit(1)
  if (page) refuse(`“${page.title}” shows this image. Take it off that page first.`)
}
