import type { Kind } from '@/db/schema'
import { escaped } from '@/lib/as-html'
import type { OldLink } from './wordpress'

// Reads the file WordPress makes under Tools, Export. In the browser of who
// chose it: the file has every comment, email address and password-protected
// text of the old site, and only what is brought is sent.
// https://wordpress.org/documentation/article/tools-export-screen/

/** A post or page as the file has it. */
export interface FileItem {
  kind: Kind
  number: number
  link: string
  slug: string
  title: string
  html: string
  excerpt: string
  /** 2020-05-01 10:00:00, in UTC; '' for one never published. */
  date: string
  /** Its main picture's address. */
  picture: string
  /** Its main picture isn't in the file. */
  pictureless: boolean
  /** Visitors of the old site did not see it: a draft, or private. */
  hidden: boolean
  /** Why its text wasn't sent. */
  without: '' | 'password' | 'long'
}

export interface OldFile {
  home: string
  name: string
  items: FileItem[]
  menus: { name: string; links: OldLink[] }[]
}

/** The file is not one to read, said for the person who chose it. */
export class Unreadable extends Error {}

/** The most of one text that is sent, in bytes: an action's body is at most 8 MB. */
const LONGEST = 4_000_000
/** What is sent at once. */
const SENT = 3_000_000
const SENT_ITEMS = 100

type Fields = Record<string, string>
interface Entry {
  is: Fields
  meta: Fields
  /** The menu it is a link of. */
  menu: string
}

const ENTITIES: Fields = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const decoded = (text: string) =>
  text.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w+));/gi, (all, dec?: string, hex?: string, name?: string) => {
    if (name) return ENTITIES[name] ?? all
    const code = dec ? Number(dec) : parseInt(hex!, 16)
    return code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })

const NOT_ONE = 'This isn’t a WordPress export file. In WordPress, open Tools, then Export, and choose All content.'
const TOKEN = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<[?!][^>]*>|<(\/?)([\w:.-]+)([^>]*)>|([^<]+)/g

/** The channel's own fields and its items. Not DOMParser: that refuses a whole file for one stray control character, and old posts have them. */
function entriesOf(xml: string): { channel: Fields; entries: Entry[] } {
  const channel: Fields = {}
  const entries: Entry[] = []
  const open: string[] = []
  let entry: Entry | null = null
  let words = ''
  let menu = false
  let key = ''
  let ended = false
  for (const [, cdata, close, name, rest, text] of xml.matchAll(TOKEN)) {
    if (cdata !== undefined) words += cdata
    else if (text !== undefined) words += decoded(text)
    else if (!name) continue
    else if (!close) {
      words = ''
      if (rest.endsWith('/')) continue
      open.push(name)
      if (name === 'item') entry = { is: {}, meta: {}, menu: '' }
      if (name === 'category') menu = /\bdomain="nav_menu"/.test(rest)
    } else {
      const inside = open.at(-2)
      if (open.pop() !== name) throw new Unreadable('wp:wxr_version' in channel ? 'This file is damaged. Export it again.' : NOT_ONE)
      if (name === 'item' && entry) {
        entries.push(entry)
        entry = null
      } else if (inside === 'channel') channel[name] ??= words
      else if (entry && inside === 'item') {
        if (name !== 'category') entry.is[name] = words
        else if (menu) entry.menu = words
      } else if (entry && inside === 'wp:postmeta') {
        if (name === 'wp:meta_key') key = words
        else entry.meta[key] = words
      }
      if (name === 'channel') ended = true
      words = ''
    }
  }
  if (!('wp:wxr_version' in channel)) throw new Unreadable(NOT_ONE)
  if (!ended) throw new Unreadable('This file stops before its end. Export it again.')
  return { channel, entries }
}

const number = (typed: string | undefined) => (/^[1-9]\d{0,9}$/.test(typed ?? '') ? Number(typed) : null)
const secure = (url: string) => url.trim().replace(/^http:/i, 'https:')
/** Posts and pages that are neither bin nor a new one nobody typed in. */
const SEEN = ['publish', 'future']
const UNSEEN = ['draft', 'pending', 'private']

/** The posts, pages and menus of an export: one file, or the several a large site is given as. */
export function readFiles(files: string[]): OldFile {
  if (files.some((it) => it.startsWith('PK'))) throw new Unreadable('This is a ZIP file. Open it, and choose the .xml files inside.')
  const read = files.map(entriesOf)
  const { channel } = read[0]
  const home = secure(channel['wp:base_blog_url'] || channel.link || '').replace(/\/$/, '')
  if (!URL.canParse(home)) throw new Unreadable('This file doesn’t say which site it is from.')
  if (read.some((one) => secure(one.channel['wp:base_blog_url'] || one.channel.link || '').replace(/\/$/, '') !== home)) throw new Unreadable('These files are from different sites. Choose one site’s at a time.')
  const byNumber = new Map<number, Entry>()
  for (const { entries } of read) {
    for (const entry of entries) {
      const its = number(entry.is['wp:post_id'])
      if (its) byNumber.set(its, entry)
    }
  }
  const typed = (type: string) => [...byNumber].filter(([, { is }]) => is['wp:post_type'] === type)
  const attached = Map.groupBy(typed('attachment'), ([, { is }]) => number(is['wp:post_parent']))
  const text = (entry: Entry) => entry.is['content:encoded'] ?? ''

  const items = (['post', 'page'] as const).flatMap((kind) =>
    typed(kind)
      .filter(([, { is }]) => SEEN.includes(is['wp:status']) || UNSEEN.includes(is['wp:status']))
      .map(([its, entry]): FileItem => {
        const { is, meta } = entry
        const main = number(meta._thumbnail_id)
        const picture = main ? secure(byNumber.get(main)?.is['wp:attachment_url'] ?? '') : ''
        const locked = !!is['wp:post_password']
        const html = locked
          ? ''
          : asShown(text(entry), {
              block: (ref) => text(byNumber.get(ref) ?? { is: {}, meta: {}, menu: '' }),
              pictures: (ids) => (ids ? ids.map((id) => byNumber.get(id)) : (attached.get(its) ?? []).map(([, it]) => it)).flatMap((it) => it?.is['wp:attachment_url'] ?? []).filter((url) => PICTURE.test(url)),
            })
        const long = new Blob([html]).size > LONGEST
        return {
          kind,
          number: its,
          link: secure(is.link ?? ''),
          slug: is['wp:post_name'] ?? '',
          title: is.title ?? '',
          html: long ? '' : html,
          excerpt: locked ? '' : (is['excerpt:encoded'] ?? '').slice(0, 20_000),
          date: /^[1-9]\d{3}-/.test(is['wp:post_date_gmt'] ?? '') ? is['wp:post_date_gmt'] : '',
          picture,
          pictureless: main !== null && !picture,
          hidden: UNSEEN.includes(is['wp:status']),
          without: locked ? 'password' : long ? 'long' : '',
        }
      }),
  )
  return { home, name: channel.title?.trim() || new URL(home).host, items, menus: menusOf(byNumber, typed) }
}

const PICTURE = /\.(?:jpe?g|png|gif|webp|avif)$/i

/** The menus, of a classic theme and of a block theme, by their main links: what is below another link is left. */
function menusOf(byNumber: Map<number, Entry>, typed: (type: string) => [number, Entry][]): OldFile['menus'] {
  const titled = (its: number | null) => (its ? (byNumber.get(its)?.is.title ?? '') : '')
  const classic = Map.groupBy(
    typed('nav_menu_item').filter(([, { is, meta, menu }]) => menu && is['wp:status'] === 'publish' && !number(meta._menu_item_menu_item_parent)),
    ([, { menu }]) => menu,
  )
  const menus = [...classic].map(([name, links]) => ({
    name,
    links: links
      .toSorted(([, a], [, b]) => Number(a.is['wp:menu_order']) - Number(b.is['wp:menu_order']))
      .map(([, { is, meta }]): OldLink => {
        const its = meta._menu_item_type === 'post_type' ? number(meta._menu_item_object_id) : null
        return { label: is.title?.trim() || titled(its), number: its, url: meta._menu_item_url ?? '' }
      }),
  }))
  for (const [, { is }] of typed('wp_navigation')) {
    if (is['wp:status'] !== 'publish') continue
    const links: OldLink[] = []
    let below = 0
    for (const [, close, name, json, alone] of (is['content:encoded'] ?? '').matchAll(BLOCK)) {
      if (close) {
        if (name === 'navigation-submenu') below--
        continue
      }
      if (below === 0 && /^navigation-(?:link|submenu)$/.test(name)) {
        const { label, id, url, kind } = attributes(json)
        const its = kind === 'post-type' && typeof id === 'number' ? id : null
        links.push({ label: (typeof label === 'string' ? label : '').replace(/<[^>]*>/g, '') || titled(its), number: its, url: typeof url === 'string' ? url : '' })
      }
      if (name === 'navigation-submenu' && !alone) below++
    }
    menus.push({ name: is.title?.trim() || 'Navigation', links })
  }
  return menus
    .map(({ name, links }) => ({ name, links: links.filter(({ label, number, url }) => label && (number || (url && !url.startsWith('#')))).map((it) => ({ ...it, label: decoded(it.label), url: it.url.slice(0, 2000) })) }))
    .filter(({ links }) => links.length > 0)
}

/** Which menu is most likely the site's main one: the first with the most links to the site itself, as a list of social accounts has none. */
export function likelyMenu({ home, menus }: Pick<OldFile, 'home' | 'menus'>): number {
  const host = (url: string) => (URL.canParse(url, `${home}/`) ? new URL(url, `${home}/`).host.replace(/^www\./, '') : '')
  const own = menus.map(({ links }) => links.filter(({ number, url }) => number || host(url) === host(home)).length)
  return Math.max(0, own.indexOf(Math.max(...own)))
}

/** <!-- wp:name {"a":1} --> and its end, or one that is all there is: /-->. WordPress writes < and > inside as \u003c and \u003e. */
const BLOCK = /<!--\s+(\/?)wp:([a-z][\w/-]*)\s+(?:(\{[^<>]*\})\s+)?(\/?)-->/g

function attributes(json: string | undefined): Record<string, unknown> {
  try {
    return json ? JSON.parse(json) : {}
  } catch {
    return {}
  }
}

interface Around {
  /** The text of a pattern kept apart, by its number. */
  block: (ref: number) => string
  /** Pictures by their numbers, or the post's own. */
  pictures: (ids: number[] | null) => string[]
}

/** In place of a block WordPress draws itself when a page is visited. */
export const WP_BLOCK = '[wp_block]'

/** Blocks with nothing to show in a page's own text: its template draws them, or they are only space. */
const SILENT = /^(?:more|nextpage|spacer|separator|navigation.*|page-list.*|search|site-.*|template-part|post-.*|query.*|comments.*|loginout)$/

/** What WordPress would show for a text it keeps: the file has it as it was saved. */
export function asShown(kept: string, around: Around, depth = 0): string {
  let text = kept.replace(BLOCK, (all, close: string, name: string, json: string | undefined, alone: string) => {
    if (close || !alone) return all
    const { ref } = attributes(json)
    if (name === 'block' && typeof ref === 'number') return depth < 5 ? asShown(around.block(ref), around, depth + 1) : ''
    // drawn when visited: html.ts says it is missing. A plugin's has the plugin's name before it
    return SILENT.test(name) ? '' : name.includes('/') ? '[plugin_block]' : WP_BLOCK
  })
  const written = BLOCK.test(kept)
  BLOCK.lastIndex = 0
  text = text.replace(/\r\n?/g, '\n')
  // what is typed in <pre> is shown as it is
  return text
    .split(/(<pre\b[\s\S]*?<\/pre>)/i)
    .map((part, i) => (i % 2 ? part : (written ? (it: string) => it : paragraphs)(embeds(shortcodes(part, around)))))
    .join('')
}

const SOURCE = /\b(?:src|mp4|m4v|webm|ogv|mov|mp3|m4a|ogg|wav)=["']?(https?:\/\/[^\s"'\]]+)/i

/** WordPress's own shortcodes, drawn. A plugin's are left for html.ts to say. */
function shortcodes(text: string, { pictures }: Around): string {
  const drawn = (urls: string[]) => `\n\n${urls.map((url) => `<figure><img src="${escaped(url)}"></figure>`).join('')}\n\n`
  return text
    .replace(/\[caption\b[^\]]*\]([\s\S]*?)\[\/caption\]/g, (_, inside: string) => {
      const [, picture, words] = inside.match(/^\s*((?:<a\b[^>]*>\s*)?<img\b[^>]*>(?:\s*<\/a>)?)([\s\S]*)$/) ?? ['', '', inside]
      return `\n\n<figure>${picture}<figcaption>${words.trim()}</figcaption></figure>\n\n`
    })
    .replace(/\[gallery\b([^\]]*)\]/g, (_, asked: string) => {
      const ids = asked.match(/\b(?:ids|include)=["']?([\d,\s]+)/)?.[1]
      return drawn(pictures(ids ? ids.split(',').map(Number) : null))
    })
    .replace(/\[embed\b[^\]]*\]\s*(\S+?)\s*\[\/embed\]/g, '\n\n$1\n\n')
    .replace(/\[(video|audio)\b([^\]]*)\](?:\s*\[\/\1\])?/g, (all, tag: string, asked: string) => {
      const source = asked.match(SOURCE)?.[1]
      return source ? `\n\n<${tag} src="${escaped(source)}"></${tag}>\n\n` : all
    })
}

const VIDEO = /^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:[^#\s]*&(?:amp;)?)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})|^https?:\/\/(?:www\.)?vimeo\.com\/(\d+)/

/** An address alone on its line is shown as what it leads to. */
function embeds(text: string): string {
  return text.replace(/^[ \t]*(https?:\/\/[^\s<>"[\]]+)[ \t]*$/gm, (_, url: string) => {
    const [, youtube, vimeo] = url.match(VIDEO) ?? []
    if (youtube) return `<iframe src="https://www.youtube.com/embed/${youtube}"></iframe>`
    if (vimeo) return `<iframe src="https://player.vimeo.com/video/${vimeo}"></iframe>`
    // typed as HTML has it: & is &amp; there, or plain
    return `<a href="${url}">${url}</a>`
  })
}

const HOLDS = 'div|section|article|aside|header|footer|main|nav|blockquote|ul|ol|dl|table|thead|tbody|tfoot|tr|figure|form|fieldset|details|address|iframe|video|audio'
const LINE = 'p|h[1-6]|li|dt|dd|td|th|caption|figcaption|summary|hr'
const ANY = `(?:${HOLDS}|${LINE})`
const OPENS = new RegExp(`<${ANY}(?=[\\s/>])[^>]*>`, 'gi')
const CLOSES = new RegExp(`</${ANY}\\s*>`, 'gi')
const HOLDER = new RegExp(`<(?:${HOLDS})(?=[\\s/>])[^>]*>`, 'gi')
const STARTS = new RegExp(`^</?${ANY}(?=[\\s/>])`, 'i')
const ENDS = new RegExp(`(?:\\s*</${ANY}\\s*>)+$`, 'i')

/** Lines typed in WordPress's older editor, which keeps no <p>: a blank line parts two paragraphs. */
function paragraphs(text: string): string {
  return text
    .replace(OPENS, '\n\n$&')
    .replace(HOLDER, '$&\n\n')
    .replace(CLOSES, '$&\n\n')
    .split(/\n\s*\n/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      if (STARTS.test(part)) return broken(part)
      const end = part.match(ENDS)?.[0] ?? ''
      const words = part.slice(0, part.length - end.length)
      return `${words.trim() && `<p>${broken(words)}</p>`}${end}`
    })
    .join('\n')
}

/** A new line is a <br>, unless it is inside a tag. */
const broken = (part: string) => part.replace(/<[^>]*>|\s*\n\s*/g, (it) => (it.startsWith('<') ? it : '<br>'))

/** What is sent to the site at once: neither too much nor too many. */
export function batches(items: FileItem[]): FileItem[][] {
  const all: FileItem[][] = []
  let size = Infinity
  for (const item of items) {
    const its = new Blob([item.html, item.excerpt, item.title]).size
    if (size + its > SENT || all.at(-1)!.length >= SENT_ITEMS) {
      all.push([])
      size = 0
    }
    all.at(-1)!.push(item)
    size += its
  }
  return all
}
