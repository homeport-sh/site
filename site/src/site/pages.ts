import { and, eq, sql } from 'drizzle-orm'
import { cache } from '@rsc-kit/core/cache'
import { changed } from '@rsc-kit/core/changed'
import type { Member } from '@/auth'
import type { Content } from '@/blocks/spec'
import { database } from '@/db'
import { pages, type Page } from '@/db/schema'

/** The page served at /. */
export const HOME = 'home'
export const SLUG = /^[a-z0-9-]+(\/[a-z0-9-]+)*$/
/** Addresses the app answers itself. */
const TAKEN = new Set(['admin', 'api'])

const tag = (slug: string) => `page:${slug}`
export const addressOf = (slug: string) => (slug === HOME ? '/' : `/${slug}`)

/** A share card must be absolute: an https address, as the bucket's are. */
const shareImageRefusal = (url: string) =>
  url === '' || /^https:\/\/[^\s"'<>]+$/i.test(url) ? null : { refused: 'The share image needs a full address, starting https://', field: 'shareImage' as const }

/** Why an address can't be a page's, or null. */
export function slugRefusal(slug: string): string | null {
  if (slug.length > 200 || !SLUG.test(slug)) return 'Lowercase letters, digits and dashes, with / between parts: pricing/teams.'
  if (TAKEN.has(slug.split('/')[0])) return `/${slug.split('/')[0]} is used by the site itself.`
  return null
}

const bySlug = cache(
  async (slug: string): Promise<Page | null> =>
    (await database().select().from(pages).where(and(eq(pages.slug, slug), eq(pages.published, true))))[0] ?? null,
  { key: 'pages.bySlug', revalidate: 3600, tags: (slug) => [tag(slug)] },
)

/** The published page at an address, or null. Junk is refused without asking the database. */
export async function pageAt(path: string): Promise<Page | null> {
  if (path === HOME) return null // it lives at /, not also at /home
  const slug = path === '' ? HOME : path
  return slugRefusal(slug) ? null : bySlug(slug)
}

export async function pageById(id: string): Promise<Page | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  return (await database().select().from(pages).where(eq(pages.id, id)))[0] ?? null
}

export interface Draft {
  slug: string
  title: string
  description: string
  /** The picture a shared link shows, over the site's own: a full https address, or ''. */
  shareImage: string
  /** The owner's CSS for this page alone, shown after the site's. */
  css: string
  published: boolean
  content: Content
}

/** A page, or what was wrong with it. */
export type Saved = { page: Page } | { refused: string; field?: 'slug' | 'shareImage' | 'css' }

const taken = (slug: string) => ({ refused: `Another page is already at ${addressOf(slug)}.`, field: 'slug' as const })
const isUniqueViolation = (error: unknown): boolean =>
  error instanceof Error && ((error as { errno?: unknown }).errno === '23505' || isUniqueViolation(error.cause))

export async function createPage(draft: Draft): Promise<Saved> {
  const refusal = slugRefusal(draft.slug)
  if (refusal) return { refused: refusal, field: 'slug' }
  const badImage = shareImageRefusal(draft.shareImage)
  if (badImage) return badImage
  const [page] = await database().insert(pages).values(draft).onConflictDoNothing({ target: pages.slug }).returning()
  if (!page) return taken(draft.slug)
  await changed(tag(page.slug))
  return { page }
}

/**
 * Saves over the version the editor opened; a page saved since is left as it
 * is. A page's CSS is the owner's to change, like the site's: anyone on the
 * team saves the rest.
 */
export async function savePage(id: string, version: number, draft: Draft, by: Member): Promise<Saved> {
  const refusal = slugRefusal(draft.slug)
  if (refusal) return { refused: refusal, field: 'slug' }
  const badImage = shareImageRefusal(draft.shareImage)
  if (badImage) return badImage
  const before = await pageById(id)
  if (!before) return { refused: 'This page was deleted.' }
  if (draft.css !== before.css && !by.roles.includes('owner')) {
    return { refused: 'Only the app’s owner can change this page’s CSS.', field: 'css' }
  }
  let page: Page | undefined
  try {
    ;[page] = await database()
      .update(pages)
      .set({ ...draft, version: sql`${pages.version} + 1`, updatedAt: new Date() })
      .where(and(eq(pages.id, id), eq(pages.version, version)))
      .returning()
  } catch (error) {
    if (isUniqueViolation(error)) return taken(draft.slug)
    throw error
  }
  if (!page) return { refused: 'This page was saved somewhere else since you opened it. Reload to see that version.' }
  // The address it had and the one it has: the old one must stop answering.
  await changed(...new Set([tag(before.slug), tag(page.slug)]))
  return { page }
}

export async function deletePage(id: string): Promise<void> {
  const [gone] = await database().delete(pages).where(eq(pages.id, id)).returning()
  if (gone) await changed(tag(gone.slug))
}
