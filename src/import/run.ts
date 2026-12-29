import { and, asc, count, desc, eq, inArray, ne, sql } from 'drizzle-orm'
import { changed } from '@rsc-kit/core/changed'
import { fetchPublic } from '@rsc-kit/core/fetch-public'
import type { Member } from '@/auth'
import type { Content } from '@/blocks/spec'
import { database } from '@/db'
import { images, importItems, imports, pages, redirects, type Import, type ImportItem, type Kind } from '@/db/schema'
import { linksTo, REDIRECTS } from '@/site/links'
import { addressOf, BLOG, draftRefusal, HOME, isUniqueViolation, tagsOf, TAKEN, type Draft } from '@/site/pages'
import { kept, LONGEST } from '@/site/redirects'
import { kick } from '@/site/schedule'
import { href } from '@/lib/href'
import { isPageId, MAX_LINKS, type SiteLink } from '@/site/look-options'
import { lookNow } from '@/site/settings'
import { copyPicture, keepPicture, UNFETCHED } from '@/site/storage'
import { keepLookForLater, waitingLook } from '@/site/waiting-look'
import { toBlocks } from './html'
import { countOf, findSite, listOf, pictureOf, READ, readOf, Unread, words, type Get, type OldLink, type OldPage, type OldSite } from './wordpress'

// Brings a WordPress site's posts and pages here, as drafts. It is work for
// the app's queue (homeport.yaml queue:): each drain does what fits in a few
// minutes and says there is more, so it goes on after a restart. First every
// post and page is listed and given its address here (or sent from its export
// file: received.ts), then each is read,
// made into blocks and saved with its redirect, in one transaction: one that
// was half done is done again, and none is made twice.

/** What reaches outside, for a test to stand in for. */
export interface Outside {
  get: Get
  copy: typeof copyPicture
  keep: typeof keepPicture
  /** Before asking the old site again, when it didn't answer. */
  waits: number[]
  /** Between two pictures of a host that asked for fewer at once. */
  gap: number
}
const REAL: Outside = { get: fetchPublic, copy: copyPicture, keep: keepPicture, waits: [5_000, 20_000, 45_000], gap: 1_000 }

export type Refused = { refused: string }
const KINDS: Kind[] = ['post', 'page']
export const ofImport = (id: string) => eq(importItems.importId, id)

/** What an address has to bring, before anything is: how many of each, or null for a kind it doesn't show. */
export async function lookOver(typed: string, get: Get = fetchPublic): Promise<{ site: OldSite; found: Record<Kind, number | null> } | Refused> {
  try {
    const site = await findSite(typed, get)
    const [posts, pages] = await Promise.all(
      KINDS.map((kind) =>
        countOf(kind, site, get).catch((error: unknown) => {
          if (error instanceof Unread) return error
          throw error
        }),
      ),
    )
    if (posts instanceof Unread && pages instanceof Unread) return { refused: posts.message }
    const n = (it: number | Unread) => (it instanceof Unread ? null : it)
    return { site, found: { post: n(posts), page: n(pages) } }
  } catch (error) {
    if (error instanceof Unread) return { refused: error.message }
    throw error
  }
}

/** Starts bringing these kinds from a site, or goes on: what came before stays as it is. */
export async function startImport(typed: string, wanted: Kind[], by: Member, get: Get = fetchPublic): Promise<{ id: string } | Refused> {
  const over = await lookOver(typed, get)
  if ('refused' in over) return over
  const { home, root, name } = over.site
  const first = (kind: Kind) => (wanted.includes(kind) && over.found[kind] ? 1 : null)
  const listing = { post: first('post'), page: first('page') }
  if (!listing.post && !listing.page) return { refused: 'There is nothing to bring.' }
  const run = { root, name, listing, state: 'running' as const, problem: '', by: by.name, startedAt: new Date() }
  try {
    const [{ id }] = await database().insert(imports).values({ home, ...run }).onConflictDoUpdate({ target: imports.home, set: run }).returning({ id: imports.id })
    await database().update(importItems).set({ state: 'waiting', notes: [] }).where(and(ofImport(id), eq(importItems.state, 'failed'), eq(importItems.hidden, false)))
    await kick()
    return { id }
  } catch (error) {
    if (isUniqueViolation(error)) return { refused: 'Another import is running. Wait for it, or stop it.' }
    throw error
  }
}

/** Goes on with one that stopped. */
export async function resumeImport(id: string): Promise<void> {
  try {
    await database().update(imports).set({ state: 'running', problem: '' }).where(and(eq(imports.id, id), eq(imports.state, 'stopped')))
  } catch (error) {
    if (!isUniqueViolation(error)) throw error
  }
  await kick()
}

export async function stopImport(id: string): Promise<void> {
  await database().update(imports).set({ state: 'stopped' }).where(and(eq(imports.id, id), eq(imports.state, 'running')))
}

/** The latest import as its page shows it, or null. */
export async function importNow() {
  const db = database()
  const [it] = await db.select().from(imports).orderBy(desc(imports.startedAt)).limit(1)
  if (!it) return null
  const [counted, drafts, look] = await Promise.all([
    db.select({ kind: importItems.kind, state: importItems.state, n: count() }).from(importItems).where(ofImport(it.id)).groupBy(importItems.kind, importItems.state),
    db
      .select({ kind: importItems.kind, hidden: importItems.hidden, n: count() })
      .from(importItems)
      .innerJoin(pages, eq(pages.id, importItems.pageId))
      .where(and(ofImport(it.id), eq(pages.published, false)))
      .groupBy(importItems.kind, importItems.hidden),
    db
      .select({ kind: importItems.kind, number: importItems.number, title: importItems.title, link: importItems.link, state: importItems.state, notes: importItems.notes, pageId: pages.id, slug: pages.slug })
      .from(importItems)
      .leftJoin(pages, eq(pages.id, importItems.pageId))
      .where(and(ofImport(it.id), ne(importItems.state, 'waiting'), sql`jsonb_array_length(${importItems.notes}) > 0`))
      .orderBy(asc(importItems.state), asc(importItems.kind), asc(importItems.number))
      .limit(LOOKED_AT + 1),
  ])
  const n = (kind: Kind, ...states: ImportItem['state'][]) => counted.filter((row) => row.kind === kind && states.includes(row.state)).reduce((all, row) => all + row.n, 0)
  const each = (what: (kind: Kind) => number) => ({ post: what('post'), page: what('page') })
  return {
    ...it,
    brought: each((kind) => n(kind, 'done')),
    waiting: each((kind) => n(kind, 'waiting')),
    drafts: each((kind) => drafts.find((row) => row.kind === kind && !row.hidden)?.n ?? 0),
    /** How many are drafts here that the old site did not show either. */
    hidden: drafts.reduce((all, row) => all + (row.hidden ? row.n : 0), 0),
    look: look.slice(0, LOOKED_AT),
    more: look.length > LOOKED_AT,
  }
}
const LOOKED_AT = 200

/** Shows the drafts an import made of a kind, each at its original date: those the old site showed too. */
export async function publishBrought(id: string, kind: Kind): Promise<number> {
  const db = database()
  const made = db.select({ id: importItems.pageId }).from(importItems).where(and(ofImport(id), eq(importItems.kind, kind), eq(importItems.state, 'done'), eq(importItems.hidden, false)))
  const shown = await db
    .update(pages)
    .set({ published: true, version: sql`${pages.version} + 1`, updatedAt: new Date() })
    .where(and(eq(pages.published, false), inArray(pages.id, made)))
    .returning({ id: pages.id, slug: pages.slug })
  if (shown.length === 0) return 0
  const tags = [...new Set([...shown.flatMap(({ slug }) => tagsOf(slug)), ...(await linksTo(shown.map((page) => page.id)))])]
  for (let i = 0; i < tags.length; i += 200) await changed(...tags.slice(i, i + 200))
  return shown.length
}

/** One word of an address: what is left of any letters once they are a-z. */
const word = (typed: string) => {
  let read = typed
  try {
    read = decodeURIComponent(typed)
  } catch {}
  return read.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

/** The address a post or page gets here: a page its own, a post under /blog. */
export function slugFor(kind: Kind, home: string, { link, slug, id }: { link: string; slug: string; id: number }): string {
  const last = word(slug) || `${kind}-${id}`
  if (kind === 'post') return `${BLOG}/${last}`.slice(0, 180).replace(/-+$/, '')
  if (!URL.canParse(link)) return last
  const url = new URL(link)
  const base = new URL(home).pathname.replace(/\/$/, '')
  const path = url.pathname.startsWith(`${base}/`) ? url.pathname.slice(base.length) : url.pathname
  // a site without tidy addresses has /?page_id=2 for every page
  const parts = url.search ? [last] : path.split('/').filter(Boolean).map((part) => word(part) || `${kind}-${id}`)
  const at = parts.join('/').slice(0, 180).replace(/[-/]+$/, '') || HOME
  // the front page, and addresses the site uses itself: beside the ones here
  return at === HOME || at.split('/')[0] === BLOG || TAKEN.has(at.split('/')[0]) ? `old-${at}` : at
}

/** The address, or it with a number, for as often as it is had by another. */
const nth = (slug: string, n: number) => (n === 1 ? slug : `${slug}-${n}`)

/** Brings what it can until then. `waiting` is what is left: homeport asks again at once while there is any. */
export async function runImport(until: Date, outside: Partial<Outside> = {}): Promise<{ processed: number; waiting: number }> {
  const [it] = await database().select().from(imports).where(eq(imports.state, 'running'))
  if (!it) return { processed: 0, waiting: 0 }
  const by = { ...REAL, ...outside }
  let processed = 0
  try {
    if (await list(it, until, by)) processed = await bring(it, until, by)
  } catch (error) {
    if (!(error instanceof Unread)) throw error
    await database().update(imports).set({ state: 'stopped', problem: error.message }).where(and(eq(imports.id, it.id), eq(imports.state, 'running')))
  }
  await changed(REDIRECTS)
  const [now] = await database().select({ state: imports.state }).from(imports).where(eq(imports.id, it.id))
  if (now?.state !== 'running') return { processed, waiting: 0 }
  return { processed, waiting: Math.max(1, await left(it.id)) }
}

async function left(id: string): Promise<number> {
  const [{ n }] = await database().select({ n: count() }).from(importItems).where(and(ofImport(id), eq(importItems.state, 'waiting')))
  return n
}

/** Asks again when the old site didn't answer: a small one is easily kept busy. */
async function patiently<T>(waits: number[], asked: () => Promise<T>): Promise<T> {
  for (const wait of waits) {
    try {
      return await asked()
    } catch (error) {
      if (!(error instanceof Unread) || error.broken) throw error
    }
    await Bun.sleep(wait)
  }
  return asked()
}

/** Gives each address asked for, or one beside it when a page here or another of the import has it. */
export async function freeAddresses(id: string): Promise<(wished: string) => string> {
  const db = database()
  const [at, had] = await Promise.all([db.select({ slug: pages.slug }).from(pages), db.select({ slug: importItems.slug }).from(importItems).where(ofImport(id))])
  const used = new Set([...at, ...had].map(({ slug }) => slug))
  return (wished) => {
    let slug = wished
    for (let n = 2; used.has(slug); n++) slug = nth(wished, n)
    used.add(slug)
    return slug
  }
}

/** Lists what there is and gives each its address here. True once all of it is. */
async function list(it: Import, until: Date, { get, waits }: Outside): Promise<boolean> {
  const db = database()
  const listing = { ...it.listing }
  if (!listing.post && !listing.page) return true
  const free = await freeAddresses(it.id)
  for (const kind of KINDS) {
    for (let page = listing[kind]; page; page = listing[kind]) {
      if (new Date() >= until) return false
      const { listed, more } = await patiently(waits, () => listOf(kind, it.root, page!, get))
      const known = listed.length
        ? await db.select({ number: importItems.number }).from(importItems).where(and(ofImport(it.id), eq(importItems.kind, kind), inArray(importItems.number, listed.map(({ id }) => id))))
        : []
      const skip = new Set(known.map(({ number }) => number))
      const rows = listed
        .filter(({ id }) => !skip.has(id))
        .map((one) => ({ importId: it.id, kind, number: one.id, link: one.link, title: one.title.slice(0, 200) || 'Untitled', slug: free(slugFor(kind, it.home, one)) }))
      listing[kind] = more ? page + 1 : null
      await db.transaction(async (tx) => {
        if (rows.length) await tx.insert(importItems).values(rows).onConflictDoNothing()
        await tx.update(imports).set({ listing }).where(eq(imports.id, it.id))
      })
    }
  }
  return true
}

/** Reads what waits, a few at a time, and makes each a draft. */
async function bring(it: Import, until: Date, outside: Outside): Promise<number> {
  const db = database()
  const everything = await db.select({ link: importItems.link, slug: importItems.slug }).from(importItems).where(ofImport(it.id))
  const went = new Map(everything.map(({ link, slug }) => [placeOf(link), addressOf(slug)]))
  went.set(placeOf(it.home), '/')
  // where most sites list their posts, on a page with no text of its own
  went.set(`/${BLOG}`, `/${BLOG}`)
  const hosts = new Set([it.home, it.root].filter(Boolean).map((url) => new URL(url).host.replace(/^www\./, '')))
  const old = (url: URL) => hosts.has(url.host.replace(/^www\./, ''))
  const moved = (url: URL) => {
    const to = old(url) ? went.get(placeOf(url.href)) : undefined
    return to ? to + url.hash : null
  }
  const copy = paced(until, outside)
  const picture = (src: string) => pictureHere(src, { ...outside, copy })

  let processed = 0
  try {
    return await bringAll()
  } catch (error) {
    // the post it was at still waits, and what was copied for it is had
    if (error instanceof OutOfTime) return processed
    throw error
  }

  async function bringAll() {
    while (new Date() < until) {
      const [now] = await db.select({ state: imports.state }).from(imports).where(eq(imports.id, it.id))
      if (now?.state !== 'running') return processed
      const items = await db.select().from(importItems).where(and(ofImport(it.id), eq(importItems.state, 'waiting'))).orderBy(asc(importItems.kind), desc(importItems.number)).limit(READ)
      if (items.length === 0) {
        const offered = await offerLook(it, { picture, moved, old }, outside)
        await db.update(imports).set({ state: 'done', offered, menu: null }).where(and(eq(imports.id, it.id), eq(imports.state, 'running')))
        return processed
      }
      const kind = items[0].kind
      const some = items.filter((item) => item.kind === kind)
      const read = new Map<number, OldPage | string>(some.flatMap(({ number, old }) => (old ? [[number, old] as const] : [])))
      const unsent = some.filter(({ old }) => !old)
      if (unsent.length) for (const [number, page] of await readEach(it, kind, unsent, outside)) read.set(number, page)
      for (const item of some) {
        if (new Date() >= until) return processed
        const found = read.get(item.number)
        if (!found || typeof found === 'string') await settle(item, 'failed', found ?? 'It is no longer on the old site.')
        else if (found.content.protected) await settle(item, 'skipped', 'It has a password on the old site.')
        else {
          const { content, notes } = await toBlocks(found.content.rendered, { link: item.link, moved, old, picture }).catch((error: unknown) => {
            // nested deeper than can be walked
            if (error instanceof RangeError) return { content: [], notes: ['It could not be read.'] }
            throw error
          })
          if (content.length === 0) await settle(item, 'skipped', ...notes, 'It has no text of its own.')
          else await save(item, found, content, notes, picture)
        }
        processed++
      }
    }
    return processed
  }
}

class OutOfTime extends Error {}

/** Copies pictures no faster than their host gives them, and stops asking one that never does. */
function paced(until: Date, { copy, waits, gap }: Outside): Outside['copy'] {
  const hosts = new Map<string, { next: number; gap: number; lost: number }>()
  return async (src) => {
    const { host } = new URL(src)
    const its = hosts.get(host) ?? { next: 0, gap: 0, lost: 0 }
    hosts.set(host, its)
    for (let tried = 0; its.lost < 3; tried++) {
      const turn = Math.max(Date.now(), its.next)
      if (turn >= until.getTime()) throw new OutOfTime()
      its.next = turn + its.gap
      await Bun.sleep(turn - Date.now())
      const made = await copy(src)
      if ('refused' in made && made.busy && tried < waits.length) {
        its.gap = gap
        its.next = Math.max(its.next, Date.now() + waits[tried])
        continue
      }
      its.lost = 'refused' in made && made.refused === UNFETCHED ? its.lost + 1 : 0
      return made
    }
    return { refused: UNFETCHED }
  }
}

/** Each of these, or why not. One that breaks the old site's answer is found by asking for them one by one. */
async function readEach(it: Import, kind: Kind, items: ImportItem[], { get, waits }: Outside): Promise<Map<number, OldPage | string>> {
  const numbers = items.map(({ number }) => number)
  try {
    return new Map((await patiently(waits, () => readOf(kind, it.root, numbers, get))).map((page) => [page.id, page]))
  } catch (error) {
    if (!(error instanceof Unread) || !error.broken) throw error
  }
  const read = new Map<number, OldPage | string>()
  for (const number of numbers) {
    try {
      for (const page of await patiently(waits, () => readOf(kind, it.root, [number], get))) read.set(page.id, page)
    } catch (error) {
      if (!(error instanceof Unread) || !error.broken) throw error
      read.set(number, error.message)
    }
  }
  // not one: it is the site that is broken, not these
  if (numbers.length > 1 && [...read.values()].every((page) => typeof page === 'string') && read.size === numbers.length) throw new Unread([...read.values()][0] as string)
  return read
}

const settle = (item: ImportItem, state: 'skipped' | 'failed', ...notes: string[]) =>
  database().update(importItems).set({ state, notes, old: null }).where(and(thisItem(item), eq(importItems.state, 'waiting')))
const thisItem = (item: ImportItem) => and(ofImport(item.importId), eq(importItems.kind, item.kind), eq(importItems.number, item.number))

/** Shortened between words. */
const upTo = (most: number, text: string) => (text.length <= most ? text : `${text.slice(0, most - 1).replace(/\s+\S*$/, '')}…`)
const HEADING = 120

/** A summary for a post without one, from its own words. */
const opening = (text: Content) => words(text.map(({ props }) => String((props as { body?: string }).body ?? '').replace(/<\/(?:p|li|h[1-6]|t[dh])>|<br>/g, '$& ')).join(' '))

/** Makes the draft, with its redirect, and marks it brought: all of it or nothing. */
async function save(item: ImportItem, old: OldPage, text: Content, notes: string[], picture: (src: string) => Promise<{ url: string } | Refused>): Promise<void> {
  const title = upTo(200, old.title) || item.title
  const heading = upTo(HEADING, title)
  const card = old._embedded ? await picture(old._embedded.replace(/^http:/i, 'https:')) : null
  const date = old.date_gmt ? new Date(`${old.date_gmt}Z`) : null
  const draft: Draft = {
    slug: item.slug,
    title,
    description: item.kind === 'post' ? upTo(300, old.excerpt || opening(text)) : '',
    shareImage: card && 'url' in card ? card.url : '',
    css: '',
    published: false,
    // a page shows no date: it needs one only to wait for
    publishAt: date && (item.kind === 'post' || date > new Date()) ? date : null,
    content: [{ type: 'hero', props: { id: `hero-${crypto.randomUUID()}`, eyebrow: '', heading, highlight: '', lead: '', align: 'left' } }, ...text],
  }
  const refusal = draftRefusal(draft)
  if (refusal) {
    await settle(item, 'failed', refusal.refused)
    return
  }
  const said = [...item.notes, ...notes, ...(heading === title ? [] : ['Its heading was shortened.']), ...(card && 'refused' in card ? [`Its main picture was not copied: ${card.refused}`] : [])]
  await database().transaction(async (tx) => {
    let page: { id: string; slug: string } | undefined
    // a page made here since it was listed keeps its address
    for (let n = 1; !page; n++) [page] = await tx.insert(pages).values({ ...draft, slug: nth(item.slug, n) }).onConflictDoNothing({ target: pages.slug }).returning({ id: pages.id, slug: pages.slug })
    const claimed = await tx
      .update(importItems)
      .set({ state: 'done', pageId: page.id, slug: page.slug, title, notes: said, old: null })
      .where(and(thisItem(item), eq(importItems.state, 'waiting')))
      .returning({ number: importItems.number })
    if (claimed.length === 0) return tx.rollback()
    const from = oldPath(item.link)
    if (from && from !== addressOf(page.slug)) await tx.insert(redirects).values({ from, to: page.id }).onConflictDoNothing()
  })
}

/** The path of an old address a redirect can be from, or null. */
function oldPath(link: string): string | null {
  if (!URL.canParse(link)) return null
  const { pathname, search } = new URL(link)
  const from = search ? null : kept(pathname)
  return from && from !== '/' && from !== `/${BLOG}` && from.length <= LONGEST && !TAKEN.has(from.split('/')[1]) ? from : null
}

/** An address of the old site, as it is compared: /2023/05/hello, with what a site without tidy addresses asks by. */
function placeOf(link: string): string {
  if (!URL.canParse(link)) return link
  const { pathname, search } = new URL(link)
  return `${kept(pathname) ?? pathname}${search}`
}

/** A picture's address here: the copy made before, or a new one, which is then among the site's images. */
async function pictureHere(src: string, { copy, keep }: Outside): Promise<{ url: string } | Refused> {
  if (src.startsWith('data:')) {
    const bytes = await fetch(src).then((it) => it.arrayBuffer()).catch(() => null)
    const url = bytes && (await keep(new Uint8Array(bytes)))
    if (!url) return { refused: 'It is not a PNG, JPEG, WebP, GIF or AVIF picture.' }
    await database().insert(images).values({ url, name: 'From the old site' }).onConflictDoNothing()
    return { url }
  }
  const [had] = await database().select({ url: images.url }).from(images).where(eq(images.source, src))
  if (had) return had
  const made = await copy(src)
  if ('refused' in made) return made
  const name = (kept(new URL(src).pathname)?.split('/').at(-1) || 'From the old site').slice(0, 300)
  await database().insert(images).values({ url: made.url, name, source: src }).onConflictDoNothing()
  return made
}

/** Leaves the old site's menu, logo and icon waiting in the settings: the menu that was picked, and the others where this site has none. True when there is something to look at. */
async function offerLook(
  it: Import,
  { picture, moved, old }: { picture: (src: string) => Promise<{ url: string } | Refused>; moved: (url: URL) => string | null; old: (url: URL) => boolean },
  { get }: Outside,
): Promise<boolean> {
  const [{ look: live, version }, held, site] = await Promise.all([lookNow(), waitingLook(), findSite(it.home, get).catch(() => null)])
  // changes someone left waiting stay, with these beside them
  const look = held?.look ?? live
  const copied = async (src: string) => {
    const here = src && (await picture(src))
    return here && 'url' in here ? here.url : ''
  }
  const logo = look.logo || (site?.logo ? await copied(await pictureOf(site.logo, site.root, get).catch(() => '')) : '')
  const favicon = look.favicon || (site ? await copied(site.icon) : '')
  const touched = JSON.stringify(look.menu) !== JSON.stringify(live.menu)
  const links = it.menu && !touched ? await menuHere(it, it.menu, moved, old) : []
  const menu = links.length ? links : look.menu
  if (logo === look.logo && favicon === look.favicon && menu === look.menu) return !!held && it.offered
  // roles matter only to CSS, which stays as it is
  const saved = await keepLookForLater(version, { ...look, logo, favicon, menu }, { id: '', name: `Import from ${it.name}`, email: '', roles: [] })
  return !('refused' in saved)
}

/** The old menu's links to what is here: a page by its id, so the link follows it, or an address. The front page and the blog are here even when theirs had no text to bring. One to a page left on the old site is dropped. */
async function menuHere(it: Import, menu: OldLink[], moved: (url: URL) => string | null, old: (url: URL) => boolean): Promise<SiteLink[]> {
  const made = await database()
    .select({ number: importItems.number, id: pages.id, slug: pages.slug })
    .from(importItems)
    .innerJoin(pages, eq(pages.id, importItems.pageId))
    .where(ofImport(it.id))
  const numbers = menu.flatMap(({ number }) => number ?? [])
  const left = await database()
    .select({ number: importItems.number, link: importItems.link })
    .from(importItems)
    .where(and(ofImport(it.id), eq(importItems.kind, 'page'), inArray(importItems.number, numbers)))
  const to = ({ number, url: typed }: OldLink) => {
    const its = number && made.find((page) => page.number === number)
    if (its) return its.id
    const { link } = left.find((page) => page.number === number) ?? {}
    const always = link && URL.canParse(link) ? moved(new URL(link)) : null
    if (always === '/' || always === `/${BLOG}`) return always
    const url = typed && URL.canParse(typed, `${it.home}/`) ? new URL(typed, `${it.home}/`) : null
    if (!url || number) return null
    const at = moved(url)
    if (at) return made.find((page) => addressOf(page.slug) === at)?.id ?? at
    return old(url) || !/^(?:https?|mailto|tel):$/.test(url.protocol) ? null : url.href
  }
  return menu
    .flatMap((link) => {
      const its = to(link)
      return its && (isPageId(its) || href(its)) ? [{ label: link.label.trim().slice(0, 60), to: its }] : []
    })
    .slice(0, MAX_LINKS)
}
