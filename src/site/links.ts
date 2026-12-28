import { inArray } from 'drizzle-orm'
import { cache } from '@rsc-kit/core/cache'
import { database } from '@/db'
import { pages, type Page } from '@/db/schema'
import { href } from '@/lib/href'
import { isPageId, type Look, type SiteLink } from './look-options'
import { addressOf, isLive } from './pages'
import { SETTINGS, siteSettings } from './settings'

// The menu and footer's links as a visitor follows them. They are on every
// page, so when a page one of them names moves, or starts or stops showing,
// every page's kept copy is dropped (linksTo, asked by pages.ts and
// schedule.ts).

type Linked = Pick<Page, 'id' | 'slug' | 'published' | 'publishAt' | 'unpublishAt'>

const pageIds = ({ menu, footerLinks }: Look) => [...new Set([...menu, ...footerLinks].map(({ to }) => to).filter(isPageId))]

/** The pages the menu and footer name. Whether each shows is asked after the cache, as a page's own visit does. */
const linkedPages = cache(
  async (): Promise<Linked[]> => {
    const ids = pageIds(await siteSettings())
    if (ids.length === 0) return []
    const { id, slug, published, publishAt, unpublishAt } = pages
    return database().select({ id, slug, published, publishAt, unpublishAt }).from(pages).where(inArray(id, ids))
  },
  { key: 'settings.linkedPages', revalidate: 3600, tags: [SETTINGS] },
)

/** Links with their addresses, without the ones to a page no visitor is shown. */
export async function followable(links: SiteLink[]): Promise<{ label: string; at: string }[]> {
  if (links.length === 0) return []
  const shown = new Map((await linkedPages()).filter((page) => isLive(page)).map(({ id, slug }) => [id, addressOf(slug)]))
  return links.flatMap(({ label, to }) => {
    const at = isPageId(to) ? shown.get(to) : href(to)
    return at ? [{ label, at }] : []
  })
}

/** What every redirect's answer, and every address without a page, is dropped by. */
export const REDIRECTS = 'redirects'

/** What to drop beside the pages themselves when these move, start or stop showing: the redirects to them, and every page's copy if the menu or footer has one of them. */
export async function linksTo(ids: string[]): Promise<string[]> {
  const linked = pageIds(await siteSettings())
  return [REDIRECTS, ...(ids.some((id) => linked.includes(id)) ? [SETTINGS] : [])]
}
