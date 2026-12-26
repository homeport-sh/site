import { desc, eq, gt, lte, sql } from 'drizzle-orm'
import { changed } from '@rsc-kit/core/changed'
import type { Member } from '@/auth'
import { database } from '@/db'
import { deletedPages, pages, pageVersions, waiting, type Page } from '@/db/schema'
import { settingsTag } from './links'
import { isUniqueViolation, scheduled, slugRefusal, tagsOf, taken, type Saved } from './pages'
import type { KeptDraft } from './waiting'

// A deleted page is out of the pages table at once, so nothing that draws the
// site can show it, and its address is free. All there was of it is kept
// beside, in one row, to restore for a while.

/** How long a deleted page can be restored. */
export const DAYS_KEPT = 30

type Dates = 'publishAt' | 'unpublishAt' | 'createdAt' | 'updatedAt'
/** A page as kept in JSON, its dates as text. */
export type KeptPage = Omit<Page, Dates> & Record<Dates, string | null>
export type KeptWaiting = { draft: KeptDraft; by: string; at: string }
export type KeptVersion = KeptWaiting & { id: string; version: number }

const oldest = sql`now() - make_interval(days => ${DAYS_KEPT})`
/** The deleted pages that can still be restored, for a query. */
export const restorable = gt(deletedPages.createdAt, oldest)

/** Takes a page off the site and keeps it to restore. Those kept long enough go for good. */
export async function deletePage(id: string, by: Member): Promise<void> {
  const gone = await database().transaction(async (tx) => {
    // held first, so a save just before is in what is kept
    const [page] = await tx.select().from(pages).where(eq(pages.id, id)).for('update')
    if (!page) return undefined
    const [held] = await tx.select().from(waiting).where(eq(waiting.pageId, id))
    const versions = await tx.select().from(pageVersions).where(eq(pageVersions.pageId, id)).orderBy(desc(pageVersions.version))
    const time = (at: Date | null) => at?.toISOString() ?? null
    await tx.insert(deletedPages).values({
      id,
      title: page.title,
      slug: page.slug,
      by: by.name,
      page: { ...page, publishAt: time(page.publishAt), unpublishAt: time(page.unpublishAt), createdAt: time(page.createdAt), updatedAt: time(page.updatedAt) },
      waiting: held ? { draft: held.draft, by: held.by, at: held.at.toISOString() } : null,
      versions: versions.map(({ id: own, version, draft, by: who, at }) => ({ id: own, version, draft, by: who, at: at.toISOString() })),
    })
    await tx.delete(pages).where(eq(pages.id, id))
    await tx.delete(deletedPages).where(lte(deletedPages.createdAt, oldest))
    return page
  })
  if (gone) await changed(...tagsOf(gone.slug), ...(await settingsTag([id])))
}

/**
 * Puts a deleted page back as it was, with the changes that waited and its
 * earlier versions, at its old address or another. It keeps its id, so the
 * menu's links to it work again.
 */
export async function restorePage(id: string, slug: string): Promise<Saved> {
  const refusal = slugRefusal(slug)
  if (refusal) return { refused: refusal, field: 'slug' }
  let page: Page | undefined
  try {
    page = await database().transaction(async (tx) => {
      const [kept] = await tx.delete(deletedPages).where(sql`${deletedPages.id} = ${id} and ${restorable}`).returning()
      if (!kept) return undefined
      const time = (at: string | null) => (at ? new Date(at) : null)
      const { publishAt, unpublishAt, createdAt, updatedAt, ...rest } = kept.page
      const [back] = await tx
        .insert(pages)
        .values({
          ...rest,
          slug,
          // an editor left open since before may not save over it
          version: rest.version + 1,
          publishAt: time(publishAt),
          unpublishAt: time(unpublishAt),
          createdAt: time(createdAt) ?? undefined,
          updatedAt: time(updatedAt) ?? undefined,
        })
        .returning()
      if (kept.waiting) {
        const { draft, by, at } = kept.waiting
        // changes that didn't move the page don't move it now
        await tx.insert(waiting).values({ pageId: id, draft: draft.slug === rest.slug ? { ...draft, slug } : draft, by, at: new Date(at) })
      }
      if (kept.versions.length > 0) await tx.insert(pageVersions).values(kept.versions.map(({ at, ...version }) => ({ ...version, pageId: id, at: new Date(at) })))
      return back
    })
  } catch (error) {
    if (isUniqueViolation(error)) return taken(slug)
    throw error
  }
  if (!page) return { refused: 'This page is no longer kept, or was restored already.' }
  await changed(...tagsOf(page.slug), ...(await settingsTag([id])))
  await scheduled(page)
  return { page }
}
