import { parseFragment } from 'parse5'
import * as z from 'zod'
import { FetchPublicError, fetchPublic, type FetchPublicOptions } from '@rsc-kit/core/fetch-public'
import type { Kind } from '@/db/schema'
import { href } from '@/lib/href'
import { textOf } from './html'

// Reads a WordPress site at the address where WordPress publishes its posts
// and pages to anyone: no password, and nothing private is there to read.
// https://developer.wordpress.org/rest-api/

/** fetchPublic, or a test's own old site. */
export type Get = (url: string, options?: FetchPublicOptions) => Promise<Response>

const HEADERS = { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; SiteImport/1.0)' }
/** How many are listed, and read whole, at once. */
const LISTED = 100
export const READ = 10

/** The old site can't be read, said for the person importing it. `broken`: it answered, but not to this question. */
export class Unread extends Error {
  constructor(
    message: string,
    readonly broken = false,
  ) {
    super(message)
  }
}
const SIGN_IN = 'This site asks for a sign-in before it shows its posts to a program, so they can’t be read from its address.'

export interface OldSite {
  /** Its front page, and where it answers programs. */
  home: string
  root: string
  name: string
  logo: number
  icon: string
}

/** A link of the old menu, as an export file has it: to a post or page by WordPress's number for it, or to an address. */
export interface OldLink {
  label: string
  number: number | null
  url: string
}

export const words = (html: string) => textOf(parseFragment(html).childNodes).replace(/\s+/g, ' ').trim()
const rendered = z.object({ rendered: z.string() }).transform(({ rendered }) => rendered)

const siteAnswer = z.object({
  name: z.string().transform(words),
  home: z.url().transform(secure),
  site_logo: z.coerce.number().int().catch(0),
  site_icon_url: z.string().catch(''),
})
const listAnswer = z.array(z.object({ id: z.number().int(), link: z.string(), slug: z.string(), title: rendered.transform(words) }))
const readAnswer = z.array(
  z.object({
    id: z.number().int(),
    date_gmt: z.string().nullish(),
    title: rendered.transform(words),
    // WordPress ends a summary it cut itself with […]
    excerpt: rendered.transform((html) => words(html).replace(/\s*(\[…\]|\[\.\.\.\])$/, '…')).catch(''),
    content: z.object({ rendered: z.string(), protected: z.boolean().catch(false) }),
    _embedded: z
      .object({ 'wp:featuredmedia': z.array(z.object({ source_url: z.string() })).min(1) })
      .transform((it) => it['wp:featuredmedia'][0].source_url)
      .catch(''),
  }),
)
export type OldPage = z.output<typeof readAnswer>[number]

export function secure(url: string): string {
  return url.replace(/^http:/i, 'https:')
}

/** A question to WordPress. A site without tidy addresses is asked as /?rest_route=/wp/v2/posts. */
function question(root: string, path: string, asked: Record<string, string>): string {
  const url = new URL(root)
  if (url.searchParams.has('rest_route')) url.searchParams.set('rest_route', `/${path}`)
  else url.pathname = `${url.pathname.replace(/\/$/, '')}/${path}`
  for (const [name, value] of Object.entries(asked)) url.searchParams.set(name, value)
  return url.href
}

async function ask<T>(get: Get, url: string, shape: z.ZodType<T>): Promise<{ answer: T; headers: Headers }> {
  const res = await get(url, { headers: HEADERS, maxBytes: 20_000_000, timeout: 30_000 }).catch((error: unknown) => {
    const code = error instanceof FetchPublicError ? error.code : null
    if (code === 'address') throw new Unread('That does not lead to a public https address.')
    throw new Unread(code === 'size' ? 'It answered with more than 20 MB.' : 'The old site did not answer.', code === 'size')
  })
  if (res.status === 401 || res.status === 403) throw new Unread(SIGN_IN)
  if (!res.ok) throw new Unread(`The old site answered with an error (${res.status}).`, res.status !== 429)
  const read = shape.safeParse(await res.json().catch(() => null))
  if (!read.success) throw new Unread('The old site’s answer could not be read.', true)
  return { answer: read.data, headers: res.headers }
}

const NOT_WORDPRESS = 'This doesn’t look like a WordPress site. Check the address.'

/** The WordPress site at an address somebody typed. */
export async function findSite(typed: string, get: Get = fetchPublic): Promise<OldSite> {
  const address = href(typed)
  if (!address || !URL.canParse(address) || !/^https?:/i.test(address)) throw new Unread('Type your site’s address, like example.com.')
  const page = await get(secure(address), { headers: { ...HEADERS, accept: 'text/html' }, timeout: 20_000 }).catch((error: unknown) => {
    if (error instanceof FetchPublicError && error.code === 'address') throw new Unread('That does not lead to a public https address.')
    // too large a page, or a slow one: the usual place is still worth asking
    return null
  })
  // every WordPress page says where its answers are, unless told not to
  const said =
    page?.headers.get('link')?.match(/<([^>]+)>;\s*rel="https:\/\/api\.w\.org\/"/)?.[1] ??
    (await page?.text())?.match(/<link\b[^>]*\brel=["']https:\/\/api\.w\.org\/["'][^>]*\bhref=["']([^"']+)["']/)?.[1].replaceAll('&#038;', '&').replaceAll('&amp;', '&')
  const root = secure(new URL(said && URL.canParse(said) ? said : '/wp-json/', secure(address)).href)
  const { answer } = await ask(get, question(root, '', { _fields: 'name,home,site_logo,site_icon_url' }), siteAnswer).catch((error: unknown) => {
    throw error instanceof Unread && error.broken ? new Unread(NOT_WORDPRESS) : error
  })
  const home = answer.home.replace(/\/$/, '')
  return { home, root, name: answer.name || new URL(home).host, logo: answer.site_logo, icon: secure(answer.site_icon_url) }
}

const kinds: Record<Kind, string> = { post: 'wp/v2/posts', page: 'wp/v2/pages' }

/** How many of a kind it has. */
export async function countOf(kind: Kind, { root }: Pick<OldSite, 'root'>, get: Get = fetchPublic): Promise<number> {
  const { headers } = await ask(get, question(root, kinds[kind], { per_page: '1', _fields: 'id' }), z.unknown())
  return Number(headers.get('x-wp-total')) || 0
}

/** A hundred of a kind, by name only, and whether there are more. */
export async function listOf(kind: Kind, root: string, page: number, get: Get) {
  const { answer, headers } = await ask(
    get,
    question(root, kinds[kind], { per_page: String(LISTED), page: String(page), orderby: 'id', order: 'asc', _fields: 'id,link,slug,title' }),
    listAnswer,
  )
  return { listed: answer, more: Number(headers.get('x-wp-totalpages')) > page }
}

/** These, whole. One that is gone since is not among them. */
export async function readOf(kind: Kind, root: string, numbers: number[], get: Get): Promise<OldPage[]> {
  const asked = { include: numbers.join(), per_page: String(numbers.length), _embed: 'wp:featuredmedia', _fields: 'id,date_gmt,title,excerpt,content,_links,_embedded' }
  return (await ask(get, question(root, kinds[kind], asked), readAnswer)).answer
}

/** A picture's address by its number: the logo is given as one. */
export async function pictureOf(number: number, root: string, get: Get): Promise<string> {
  const { answer } = await ask(get, question(root, `wp/v2/media/${number}`, { _fields: 'source_url' }), z.object({ source_url: z.string() }))
  return secure(answer.source_url)
}
