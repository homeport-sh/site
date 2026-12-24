import * as z from 'zod'
import { href } from '@/lib/href'

// What a site's settings can be: plain data, for the settings page in the
// browser and for the server alike (settings.ts reads and saves them).

/** The fonts a site can pick, all served by the app itself (styles.css): no request to Google. */
export const FONTS = {
  default: { label: 'The template’s: plain text, serif headings', text: null, headings: null, weight: null },
  geist: { label: 'Geist', text: "'Geist Variable'", headings: "'Geist Variable'", weight: 600 },
  inter: { label: 'Inter', text: "'Inter Variable'", headings: "'Inter Variable'", weight: 600 },
  serif: { label: 'Source Serif', text: "'Source Serif 4 Variable'", headings: "'Source Serif 4 Variable'", weight: 600 },
  mono: { label: 'Geist Mono', text: "'Geist Mono Variable'", headings: "'Geist Mono Variable'", weight: 600 },
} as const

export const RADII = {
  square: { label: 'Square', value: '0' },
  small: { label: 'Slightly round', value: '0.375rem' },
  default: { label: 'Round', value: null },
  large: { label: 'Very round', value: '1rem' },
} as const

export const SCHEMES = {
  system: 'As the visitor’s device is set',
  light: 'Always light',
  dark: 'Always dark',
} as const

type Font = keyof typeof FONTS
type Radius = keyof typeof RADII
type Scheme = keyof typeof SCHEMES
const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]]

/** An image's address, given in full: a share card must be absolute, and the bucket's are. */
const image = z
  .string()
  .trim()
  .max(2000)
  .refine((url) => url === '' || /^https:\/\/[^\s"'<>]+$/i.test(url), 'A full address, starting https://')

/** Custom CSS, the site's or a page's: as long as it may be. */
export const css = z.string().max(50_000, 'Up to 50,000 characters of CSS')

/** A menu or footer link: its words, and where it goes - a page of the site by its id, so the link follows the page when it moves, or an address. */
export interface SiteLink {
  label: string
  to: string
}

/** The most links the menu may have, and the footer. */
export const MAX_LINKS = 8

const PAGE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
export const isPageId = (to: string) => PAGE_ID.test(to)

const links = z
  .array(
    z.object({
      label: z.string().trim().min(1, 'The link needs words').max(60, 'Up to 60 characters'),
      to: z
        .string()
        .trim()
        .max(2000)
        .refine((to) => isPageId(to) || href(to) !== null, 'Pick a page, or type an address like example.com/shop'),
    }),
  )
  .max(MAX_LINKS, `Up to ${MAX_LINKS} links`)

/** What the settings page sends, checked again here: none of it reaches a page unchecked. */
export const lookSchema = z.object({
  name: z.string().trim().max(80),
  logo: image,
  favicon: image,
  shareImage: image,
  accent: z
    .string()
    .trim()
    .regex(/^(#[0-9a-f]{6})?$/i, 'A colour like #0d9488')
    .transform((hex) => hex.toLowerCase()),
  font: z.enum(keys(FONTS)),
  radius: z.enum(keys(RADII)),
  scheme: z.enum(keys(SCHEMES)),
  menu: links,
  footerText: z.string().trim().max(500, 'Up to 500 characters'),
  footerLinks: links,
  css,
})

export interface Look {
  name: string
  logo: string
  favicon: string
  shareImage: string
  accent: string
  font: Font
  radius: Radius
  scheme: Scheme
  menu: SiteLink[]
  footerText: string
  footerLinks: SiteLink[]
  css: string
}

/** The template's own look: what a site has until its settings are saved. */
export const DEFAULTS: Look = {
  name: '',
  logo: '',
  favicon: '',
  shareImage: '',
  accent: '',
  font: 'default',
  radius: 'default',
  scheme: 'system',
  menu: [],
  footerText: '',
  footerLinks: [],
  css: '',
}
