import { parseFragment, serializeOuter, type DefaultTreeAdapterTypes } from 'parse5'
import { richText } from '@/blocks/rich-text'
import type { Content } from '@/blocks/spec'
import { escaped } from '@/lib/as-html'
import { WP_BLOCK } from './file'
import { videoPage } from './video'

// A WordPress post's HTML, made into a page's blocks. The rich text field
// decides what is kept (blocks/rich-text.tsx); this is what has to be done
// before it: pictures copied, links pointed at their new addresses, and what
// can't come over replaced or said, never dropped in silence.

type Node = DefaultTreeAdapterTypes.ChildNode
type Element = DefaultTreeAdapterTypes.Element
type Text = DefaultTreeAdapterTypes.TextNode

const isElement = (node: Node): node is Element => 'tagName' in node
const isText = (node: Node): node is Text => node.nodeName === '#text'
const attribute = (node: Element, name: string) => node.attrs.find((it) => it.name === name)?.value.trim() ?? ''
function set(node: Element, name: string, value: string) {
  node.attrs = [...node.attrs.filter((it) => it.name !== name), { name, value }]
}

export function textOf(nodes: Node[]): string {
  return nodes.map((node) => (isText(node) ? node.value : isElement(node) ? textOf(node.childNodes) : '')).join('')
}

export interface Bringing {
  /** The post's own address, which its links and pictures may be relative to. */
  link: string
  /** Where an address of the old site went, or null: it isn't among what is brought. */
  moved: (url: URL) => string | null
  /** Whether an address is the old site's. */
  old: (url: URL) => boolean
  /** Copies a picture, an https address or a data: one, and answers the copy's address. */
  picture: (src: string) => Promise<{ url: string } | { refused: string }>
}

const BUILT = /\b(?:elementor-(?:element|section|widget)|et_pb_\w+|vc_row|fl-builder-content|brxe-\w+)/
/** A shortcode whose plugin isn't there to draw it: [contact-form-7 id="1"], [et_pb_row]. Not [sic], nor items[0]. */
const SHORTCODE = /\[\/?(?:[a-z][\w-]*(?:\s+[\w-]+=(?:"[^"\]]*"|“[^”\]]*”|'[^'\]]*'|[^\s\]"']+))+|[a-z]+(?:_[a-z0-9]+)+|contact-form-7[^\]]*|gallery|caption|playlist)\s*\/?\]/gi
/** What a browser opens as a file, not as a page. */
const FILE = /\.(?:jpe?g|png|gif|webp|pdf|docx?|xlsx?|pptx?|odt|csv|zip|epub|mp3|mp4|m4a|mov|wav)$/i
/** A picture behind an element, in its style. */
const BEHIND = /\bbackground(?:-image)?\s*:[^;]*?url\(\s*(["']?)(.*?)\1\s*\)/i
/** Most likely a photo: what is only for show has nothing behind it, which takes a PNG. */
const PHOTO = /\.(?:jpe?g|webp|avif)$/i
const AT_ONCE = 3

const counted = (n: number, one: string, more: string) => (n === 0 ? [] : [n === 1 ? one : `${n} ${more}`])

/** A post's text as blocks, and what a person should look at. */
export async function toBlocks(html: string, { link, moved, old, picture }: Bringing): Promise<{ content: Content; notes: string[] }> {
  const root = parseFragment(html, { scriptingEnabled: false })
  const pictures: Element[] = []
  const files = new Set<string>()
  const left = new Set<string>()
  const behind = new Set<string>()
  /** Something of the page has been met: what is behind it from here on isn't its top. */
  let begun = false
  const met = { behind: 0, video: 0, embed: 0, form: 0, shortcode: 0, own: 0, long: 0 }
  const absolute = (typed: string) => (typed && URL.canParse(typed, link) ? new URL(typed, link) : null)
  /** A line with a link in it, in place of what can't be shown. */
  const instead = (says: string, to: URL | null): Node[] => (to && /^https?:$/.test(to.protocol) ? parseFragment(`<p><a href="${escaped(to.href)}">${says}</a></p>`).childNodes : [])

  /** What a node becomes: itself, something else, or nothing. */
  function become(node: Node, code: boolean): Node[] {
    if (isText(node)) {
      if (!code) node.value = node.value.replace(SHORTCODE, (it) => {
          if (!it.startsWith('[/')) met[it === WP_BLOCK ? 'own' : 'shortcode']++
          return ''
        })
      if (node.value.trim()) begun = true
      return [node]
    }
    if (!isElement(node)) return []
    switch (node.tagName) {
      case 'script':
      case 'style':
      case 'template':
      case 'noscript': // what a lazy picture has in it is the picture beside it again
        return []
      case 'form': {
        const search = attribute(node, 'role') === 'search' || node.childNodes.some((it) => isElement(it) && attribute(it, 'type') === 'search')
        if (!search) met.form++
        return []
      }
      case 'iframe': {
        const to = absolute(attribute(node, 'data-src') || attribute(node, 'data-lazy-src') || attribute(node, 'src'))
        const watched = to && videoPage(to.href)
        if (!watched) {
          const line = instead('Open what was shown here', to)
          met.embed += line.length
          return line
        }
        met.video++
        return instead('Watch the video', new URL(watched))
      }
      case 'video':
      case 'audio': {
        const source = node.childNodes.find((it): it is Element => it.nodeName === 'source')
        const to = absolute(attribute(node, 'src') || (source ? attribute(source, 'src') : ''))
        if (to) files.add(nameOf(to))
        return instead(node.tagName === 'video' ? 'Watch the video' : 'Listen', to)
      }
      case 'img': {
        // an emoji WordPress drew as a picture
        if (/\b(?:wp-smiley|emoji)\b/.test(attribute(node, 'class'))) return parseFragment(escaped(attribute(node, 'alt'))).childNodes
        // a visitor counter
        if (attribute(node, 'width') === '1' || attribute(node, 'height') === '1') return []
        set(node, 'src', attribute(node, 'data-src') || attribute(node, 'data-lazy-src') || attribute(node, 'data-orig-src') || attribute(node, 'src'))
        pictures.push(node)
        begun = true
        return [node]
      }
      case 'ul':
        // a gallery, as WordPress's first block editor made one: its pictures, without a list's dots
        if (/\b(?:blocks-gallery-grid|wp-block-gallery)\b/.test(attribute(node, 'class'))) return node.childNodes.flatMap((it) => (isElement(it) ? it.childNodes.flatMap((inside) => become(inside, code)) : []))
        break
      case 'a': {
        const to = attribute(node, 'href').startsWith('#') ? null : absolute(attribute(node, 'href'))
        if (to && /^https?:$/.test(to.protocol)) {
          const here = moved(to)
          set(node, 'href', here ?? to.href)
          // a picture that opens itself larger is kept as the picture alone
          if (!here && old(to) && textOf(node.childNodes).trim()) {
            if (FILE.test(to.pathname)) files.add(nameOf(to))
            else met.behind++
          }
        }
      }
    }
    const at = absolute(attribute(node, 'style').match(BEHIND)?.[2] ?? '')
    let top: Node[] = []
    if (at && /^https?:$/.test(at.protocol)) {
      if (!begun && PHOTO.test(at.pathname)) top = parseFragment(`<img src="${escaped(at.href)}">`).childNodes.flatMap((it) => become(it, code))
      else behind.add(nameOf(at))
    }
    const video = elementorVideo(node)
    node.childNodes = node.childNodes.flatMap((it) => become(it, code || node.tagName === 'pre' || node.tagName === 'code'))
    if (video) node.childNodes.push(...become(video, code))
    return [...top, node]
  }
  const nodes = root.childNodes.flatMap((node) => become(node, false))

  const gone = new Set<Node>()
  const whereOf = (typed: string) => {
    const at = absolute(typed)
    if (at?.protocol === 'http:') at.protocol = 'https:'
    return at?.href ?? ''
  }
  const waiting = [...Map.groupBy(pictures, (it) => whereOf(attribute(it, 'src')))]
  await Promise.all(
    Array.from({ length: AT_ONCE }, async () => {
      for (let next = waiting.shift(); next; next = waiting.shift()) {
        const [at, drawn] = next
        const copy = at ? await picture(at) : { refused: 'It has no address.' }
        for (const it of drawn) {
          if ('url' in copy) set(it, 'src', copy.url)
          // shown from the old site for as long as that is there
          else if (at.startsWith('https:')) set(it, 'src', at)
          else gone.add(it)
        }
        if ('refused' in copy) left.add(`${at.startsWith('https:') ? nameOf(new URL(at)) : 'one inside the text'} (${copy.refused.replace(/\.$/, '')})`)
      }
    }),
  )

  const keep = (all: Node[]): Node[] =>
    all.filter((node) => {
      if (gone.has(node)) return false
      if (isElement(node)) node.childNodes = keep(node.childNodes)
      return true
    })

  /** The text as the rich text field keeps it, in as many parts as its longest allows. */
  function parts(some: Node[]): string[] {
    // in a <div>, or a text opening with another tag is taken for typed words
    const read = richText.safeParse(`<div>${some.map((it) => serializeOuter(it)).join('')}</div>`)
    if (read.success) return read.data ? [read.data] : []
    if (some.length > 1) {
      const half = Math.ceil(some.length / 2)
      return [...parts(some.slice(0, half)), ...parts(some.slice(half))]
    }
    if (some.length === 1 && isElement(some[0]) && /^(?:div|section|article|main|figure)$/.test(some[0].tagName)) return parts(some[0].childNodes)
    met.long++
    return []
  }
  const bodies = parts(keep(nodes))

  return {
    content: bodies.map((body) => ({ type: 'text', props: { id: `text-${crypto.randomUUID()}`, heading: '', body } })),
    notes: [
      ...(BUILT.test(html) ? ['Made with a page builder: its columns now follow one another.'] : []),
      ...counted(met.form, 'A form did not come over. Add a contact form in its place.', 'forms did not come over. Add a contact form in their place.'),
      ...counted(met.shortcode, 'Something a plugin drew did not come over.', 'things a plugin drew did not come over.'),
      ...counted(met.own, 'Something WordPress draws itself, such as a list of latest posts, did not come over.', 'things WordPress draws itself, such as a list of latest posts, did not come over.'),
      ...counted(met.video, 'A video became a link.', 'videos became links.'),
      ...counted(met.embed, 'Something shown from another site became a link.', 'things shown from other sites became links.'),
      ...counted(met.behind, 'A link goes to a page of the old site that is not here.', 'links go to pages of the old site that are not here.'),
      ...counted(met.long, 'One part was too long and was left out.', 'parts were too long and were left out.'),
      ...(left.size ? [`Pictures not copied: ${some(left)}.`] : []),
      ...(html.includes('background_background') ? ['What was behind its text, a colour or a picture, did not come over.'] : []),
      ...(behind.size ? [`Behind the text on the old page, and not here: ${some(behind)}.`] : []),
      ...(files.size ? [`Files still on the old site: ${some(files)}.`] : []),
    ],
  }
}

const all = (node: Element): Element[] => [node, ...node.childNodes.filter(isElement).flatMap(all)]

/** The video of an Elementor widget that a script puts in the page, or opens over it: the page has only its address. */
function elementorVideo(node: Element): Node | null {
  if (!/\belementor-widget-video\b/.test(attribute(node, 'class'))) return null
  const inside = all(node)
  if (inside.some((it) => it.tagName === 'iframe' || it.tagName === 'video')) return null
  const kept = (typed: string): Record<string, unknown> => {
    try {
      return JSON.parse(typed) ?? {}
    } catch {
      return {}
    }
  }
  const { url } = kept(inside.map((it) => attribute(it, 'data-elementor-lightbox')).find(Boolean) ?? '')
  const settings = kept(attribute(node, 'data-settings'))
  const at = [url, settings[settings.video_type === 'vimeo' ? 'vimeo_url' : 'youtube_url']].find((it) => typeof it === 'string' && it)
  if (typeof at !== 'string') return null
  return parseFragment(videoPage(at) ? `<iframe src="${escaped(at)}"></iframe>` : `<video src="${escaped(at)}"></video>`).childNodes[0]
}

function nameOf(url: URL): string {
  const last = url.pathname.split('/').at(-1) || url.host
  try {
    return decodeURIComponent(last).slice(0, 100)
  } catch {
    return last.slice(0, 100)
  }
}

/** The first few, and how many more. */
function some(names: Set<string>): string {
  const all = [...names]
  return all.length > 5 ? `${all.slice(0, 5).join(', ')} and ${all.length - 5} more` : all.join(', ')
}
