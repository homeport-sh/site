import { eq, inArray } from 'drizzle-orm'
import { cache } from '@rsc-kit/core/cache'
import { changed } from '@rsc-kit/core/changed'
import { database } from '@/db'
import { pages, redirects, type Redirect } from '@/db/schema'
import { env } from '@/env'
import { href } from '@/lib/href'
import { REDIRECTS } from './links'
import { isPageId } from './look-options'
import { addressOf, HOME, isLive, isUniqueViolation, pageAt, TAKEN, BLOG } from './pages'

// Addresses that moved: where a visitor to one is sent. A page of the site is
// kept by its id, so its redirects follow it when it moves again (as the
// menu's links do). A page that shows at the address is shown instead.

export const LONGEST = 1000

/** A path as redirects are kept and looked up: /2023/05/hello, decoded, no slash after it, lowercase as WordPress reads it. Null when it is no address. */
export function kept(path: string): string | null {
  try {
    return `/${decodeURIComponent(path).replace(/^\/+|\/+$/g, '').toLowerCase()}`
  } catch {
    return null
  }
}

/** The page a visitor is shown at a kept path, or null. */
const shownAt = (path: string) => pageAt(path.slice(1))

const target = cache(
  async (from: string) => {
    const [found] = await database().select({ to: redirects.to }).from(redirects).where(eq(redirects.from, from))
    if (!found) return null
    if (!isPageId(found.to)) return { to: found.to, page: null }
    const { slug, published, publishAt, unpublishAt } = pages
    const [page] = await database().select({ slug, published, publishAt, unpublishAt }).from(pages).where(eq(pages.id, found.to))
    return page ? { to: found.to, page } : null
  },
  { key: 'redirects.target', revalidate: 3600, tags: [REDIRECTS] },
)

/** Where a visitor to a path with no page is sent, or null. Never to a page they would not be shown. */
export async function redirectAt(path: string): Promise<string | null> {
  const from = kept(path)
  if (!from || from.length > LONGEST) return null
  const found = await target(from)
  if (!found?.page) return found?.to ?? null
  return isLive(found.page) ? addressOf(found.page.slug) : null
}

type Refused = { refused: string; field: 'from' | 'to' }
const refusedFrom = (refused: string): Refused => ({ refused, field: 'from' })
const refusedTo = (refused: string): Refused => ({ refused, field: 'to' })

/** An old address as typed or pasted, with its old domain or without. */
async function readFrom(typed: string): Promise<{ from: string } | Refused> {
  const path = typed.trim().replace(/^https?:\/\/[^/?#]*/i, '')
  if (path.includes('?')) return refusedFrom('Only the part before the ? can be redirected.')
  const from = kept(path.replace(/#.*$/, ''))
  if (from === null || from.length > LONGEST) return refusedFrom('That is not an address.')
  if (from === '/') return refusedFrom('The front page can’t be redirected: change the home page instead.')
  const first = from.split('/')[1]
  if (TAKEN.has(first) || from === `/${BLOG}`) return refusedFrom(`/${first} is used by the site itself.`)
  if (await shownAt(from)) return refusedFrom(`A page is at ${from}. Change its address first.`)
  return { from }
}

/** The path a destination has on this site, or null when it is another site's. */
function ownPath(to: string): string | null {
  const url = new URL(to, env.APP_URL ?? 'http://this.site')
  return to.startsWith('/') || (env.APP_URL && url.host === new URL(env.APP_URL).host) ? kept(url.pathname) : null
}

/** Where to, as typed: a page of the site by its id, or an address. */
async function readTo(typed: string, from: string): Promise<{ to: string } | Refused> {
  const to = href(typed)
  if (!to || !/^(https?:\/\/|\/)/i.test(to) || !URL.canParse(to, 'http://this.site')) return refusedTo('Start with / for a page here, or https:// for another site.')
  const db = database()
  // followed as a visitor would be, through redirects already here
  const passed = new Set([from])
  for (let path = ownPath(to); path !== null && !(await shownAt(path)); ) {
    if (passed.has(path)) return refusedTo('That leads back to itself.')
    passed.add(path)
    const [next] = await db.select({ to: redirects.to }).from(redirects).where(eq(redirects.from, path))
    path = next && !isPageId(next.to) ? ownPath(next.to) : null
  }
  const path = ownPath(to)
  if (path === null || /[?#]/.test(to)) return { to }
  const [page] = await db.select({ id: pages.id }).from(pages).where(eq(pages.slug, path.slice(1) || HOME))
  return { to: page?.id ?? to }
}

/** Adds a redirect, or changes one. */
export async function saveRedirect(id: string | null, typed: { from: string; to: string }): Promise<{ redirect: Redirect } | Refused> {
  const read = await readFrom(typed.from)
  if ('refused' in read) return read
  const { from } = read
  const to = await readTo(typed.to, from)
  if ('refused' in to) return to
  const values = { from, ...to }
  try {
    const [redirect] = id
      ? await database().update(redirects).set(values).where(eq(redirects.id, id)).returning()
      : await database().insert(redirects).values(values).returning()
    if (!redirect) return refusedFrom('This redirect was removed.')
    await changed(REDIRECTS)
    return { redirect }
  } catch (error) {
    if (isUniqueViolation(error)) return refusedFrom(`${from} is already redirected.`)
    throw error
  }
}

export async function removeRedirect(id: string): Promise<void> {
  await database().delete(redirects).where(eq(redirects.id, id))
  await changed(REDIRECTS)
}

/** Redirects as the admin shows them: a page by its address now. */
export async function listed(rows: Redirect[]): Promise<Redirect[]> {
  const ids = rows.map(({ to }) => to).filter(isPageId)
  const at = new Map(ids.length === 0 ? [] : (await database().select({ id: pages.id, slug: pages.slug }).from(pages).where(inArray(pages.id, ids))).map(({ id, slug }) => [id, addressOf(slug)]))
  return rows.map((row) => ({ ...row, to: isPageId(row.to) ? (at.get(row.to) ?? 'A page since deleted') : row.to }))
}
