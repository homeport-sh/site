import { escaped } from '@/lib/as-html'
import { videoPage } from './video'

// What a page builder keeps in place of HTML, as HTML. An export file has a
// Divi or WPBakery page as the builder's own shortcodes, with the pictures,
// headings and buttons in their attributes; of an Elementor page it has the
// HTML, and what is behind it apart.

type Asked = Record<string, string>
/** What stands before the text inside, and what after. */
type Drawn = [before: string, after?: string]

/** In place of what a plugin draws when a page is visited: html.ts says it is missing. */
export const PLUGIN_BLOCK = '[plugin_block]'

/** A shortcode of theirs, or its end. */
const TAG = /\[(\/?)((?:et_pb|vc)_\w+)((?:"[^"]*"|[^"\]])*?)(\/?)\]/g
const ATTRIBUTE = /([\w-]+)="([^"]*)"/g

function attributes(typed: string): Asked {
  const asked: Asked = {}
  for (const [, name, value] of typed.matchAll(ATTRIBUTE)) {
    // Divi's way of keeping what would end an attribute; and what it looks up when a page is visited
    if (!value.startsWith('@ET-DC@')) asked[name] = value.replaceAll('%22', '"').replaceAll('%91', '[').replaceAll('%93', ']').trim()
  }
  return asked
}

const plain = (typed = '') => typed.replace(/<[^>]*>/g, '').replaceAll('<', '&lt;').trim()
const line = (words: string, tag = 'p') => (words ? `\n\n<${tag}>${words}</${tag}>\n\n` : '')
const heading = (typed?: string, tag = 'h3') => line(plain(typed), tag)
const picture = (url?: string, alt = '') => (url ? `\n\n<figure><img src="${escaped(url)}" alt="${escaped(alt)}"></figure>\n\n` : '')
const button = (words?: string, url?: string) => (plain(words) ? line(`<a href="${escaped(url || '#')}">${plain(words)}</a>`) : '')
/** Drawn as an address alone on its line is, or by the browser. */
const video = (url?: string) => (!url ? '' : videoPage(url) ? `\n\n${url}\n\n` : `\n\n<video src="${escaped(url)}"></video>\n\n`)
/** A picture behind what follows. */
const behind = (url?: string) => (url ? `<div style="background-image:url('${escaped(url)}')"></div>` : '')
const FORM: Drawn = ['\n\n<form>', '</form>\n\n']

/** Only where things are, or space between them. */
const LAYOUT = /^(?:et_pb_(?:column|column_inner|row|row_inner|text|code|fullwidth_code|tabs|accordion|counters|slider|fullwidth_slider|video_slider|pricing_tables|social_media_follow|divider|sidebar|post_\w+|fullwidth_post_\w+|comments|search|contact_field|map|fullwidth_map)|vc_(?:row|row_inner|column|column_inner|column_text|section|empty_space|separator|icon|message|tta_\w+|tabs|tour|accordion))$/

const DIVI: Record<string, (asked: Asked, pictures: (ids: string) => string) => Drawn> = {
  section: (it) => [behind(it.background_image)],
  image: (it) => [picture(it.src, it.alt)],
  fullwidth_image: (it) => [picture(it.src, it.alt)],
  button: (it) => [button(it.button_text, it.button_url)],
  fullwidth_header: (it) => [
    behind(it.background_image || it.background_url) + picture(it.logo_image_url) + picture(it.header_image_url) + heading(it.title, 'h2') + line(plain(it.subhead)),
    button(it.button_one_text, it.button_one_url) + button(it.button_two_text, it.button_two_url),
  ],
  slide: (it) => [picture(it.background_image) + picture(it.image, it.image_alt) + video(it.video_url) + heading(it.heading), button(it.button_text, it.button_link)],
  blurb: (it) => [picture(it.image, it.alt) + heading(it.title)],
  testimonial: (it) => [picture(it.portrait_url), line([it.author, it.job_title, it.company_name].map(plain).filter(Boolean).join(', '))],
  team_member: (it) => [picture(it.image_url) + heading(it.name) + line(plain(it.position))],
  cta: (it) => [heading(it.title), button(it.button_text, it.button_url)],
  pricing_table: (it) => [
    heading(it.title) + line(plain(it.subtitle)) + line(plain(it.sum) && `${plain(it.currency)}${plain(it.sum)}${plain(it.per) && `/${plain(it.per)}`}`),
    button(it.button_text, it.button_url),
  ],
  counter: (it) => ['', line(plain(it.percent) && `${plain(it.percent).replace(/%$/, '')}%`)],
  number_counter: (it) => [numbered(it)],
  circle_counter: (it) => [numbered(it)],
  toggle: (it) => [heading(it.title)],
  accordion_item: (it) => [heading(it.title)],
  tab: (it) => [heading(it.title)],
  video: (it) => [video(it.src)],
  video_slider_item: (it) => [video(it.src)],
  audio: (it) => [heading(it.title) + (it.audio ? `\n\n<audio src="${escaped(it.audio)}"></audio>\n\n` : '')],
  gallery: (it, pictures) => [pictures(it.gallery_ids ?? '')],
  social_media_follow_network: (it) => (it.url && it.url !== '#' ? [`\n\n<p><a href="${escaped(it.url)}">`, '</a></p>\n\n'] : ['\n\n', '\n\n']),
  map_pin: (it) => [heading(it.title) + line(plain(it.pin_address))],
  contact_form: () => FORM,
  signup: (it) => [heading(it.title), FORM.join('')],
  login: (it) => [heading(it.title), FORM.join('')],
}

function numbered({ number, percent_sign, title }: Asked): string {
  return plain(number) ? heading(`${plain(number)}${percent_sign === 'off' ? '' : '%'}`) + line(plain(title)) : ''
}

/** url:https%3A%2F%2Fa.example%2F|title:Go, as WPBakery keeps a link. */
const linked = (kept = '') => {
  const url = kept.match(/(?:^|\|)url:([^|]*)/)?.[1] ?? ''
  try {
    return decodeURIComponent(url)
  } catch {
    return url
  }
}

const WPBAKERY: typeof DIVI = {
  single_image: (it, pictures) => [picture(it.custom_src) || pictures(it.image ?? '')],
  gallery: (it, pictures) => [pictures(it.images ?? '')],
  images_carousel: (it, pictures) => [pictures(it.images ?? '')],
  custom_heading: (it) => [heading(it.text)],
  text_separator: (it) => [heading(it.title)],
  btn: (it) => [button(it.title, linked(it.link))],
  button: (it) => [button(it.title, linked(it.link) || it.href)],
  cta: (it) => [heading(it.h2) + line(plain(it.h4)), button(it.btn_title, linked(it.btn_link))],
  toggle: (it) => [heading(it.title)],
  tta_section: (it) => [heading(it.title)],
  tab: (it) => [heading(it.title)],
  accordion_tab: (it) => [heading(it.title)],
  video: (it) => [heading(it.title) + video(it.link)],
}

/** Typed HTML, which WPBakery keeps so that nothing changes it, and scripts it keeps the same way. */
const RAW = /\[vc_raw_(html|js)\b[^\]]*\]([\s\S]*?)\[\/vc_raw_\1\]/g

/** A text's Divi and WPBakery shortcodes, drawn. Those that show what is kept elsewhere become what html.ts says is missing. */
export function builders(text: string, pictures: (ids: string) => string): string {
  if (!/\[(?:et_pb|vc)_/.test(text)) return text
  const kept = text.replace(RAW, (_, what: string, inside: string) => {
    if (what === 'js') return ''
    try {
      return `\n\n${decodeURIComponent(atob(inside.trim()))}\n\n`
    } catch {
      return PLUGIN_BLOCK
    }
  })
  /** How many ends of each are still to come: one without an end is all there is. */
  const ends = new Map<string, number>()
  for (const [, close, name] of kept.matchAll(TAG)) if (close) ends.set(name, (ends.get(name) ?? 0) + 1)
  const open = new Map<string, string[]>()
  return kept.replace(TAG, (_, close: string, name: string, typed: string, alone: string) => {
    if (close) {
      ends.set(name, ends.get(name)! - 1)
      return open.get(name)?.pop() ?? '\n\n'
    }
    const [, builder, module] = name.match(/^(et_pb|vc)_(.*)$/)!
    const draw = (builder === 'vc' ? WPBAKERY : DIVI)[module]
    const [before, after = '\n\n']: Drawn = draw ? draw(attributes(typed), pictures) : [LAYOUT.test(name) ? '\n\n' : PLUGIN_BLOCK]
    if (alone || !ends.get(name)) return `${before}${after}`
    open.set(name, [...(open.get(name) ?? []), after])
    return `${before}\n\n`
  })
}

interface Part {
  settings?: { background_background?: unknown; background_image?: { url?: unknown } }
  elements?: Part[]
}

/** The pictures behind an Elementor page's parts: of its first part, and of the others. The page's text doesn't have them. */
function behindElementor(data: string | undefined): [first: string[], rest: string[]] {
  const of = (part: Part): string[] => {
    const url = part.settings?.background_background === 'classic' ? part.settings.background_image?.url : ''
    return [...(typeof url === 'string' && url ? [url] : []), ...(part.elements ?? []).flatMap(of)]
  }
  try {
    const [first, ...rest] = (JSON.parse(data || '[]') as Part[]).map(of)
    return [first ?? [], rest.flat()]
  } catch {
    return [[], []]
  }
}

/** A page's text inside what its builder would have around it, with what is behind it. */
export function built(kept: string, meta: Asked, shown: string): string {
  if (!shown.trim()) return shown
  if (meta._elementor_edit_mode === 'builder') {
    const [first, rest] = behindElementor(meta._elementor_data).map((urls) => urls.map(behind).join(''))
    return `<div class="elementor-section">${first}${shown}${rest}</div>`
  }
  const by = kept.includes('[et_pb_') ? 'et_pb_section' : kept.includes('[vc_') ? 'vc_row' : ''
  return by ? `<div class="${by}">${shown}</div>` : shown
}
