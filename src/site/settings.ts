import { eq } from 'drizzle-orm'
import { cache } from '@rsc-kit/core/cache'
import { changed } from '@rsc-kit/core/changed'
import type { Member } from '@/auth'
import { database } from '@/db'
import { settings } from '@/db/schema'
import { DEFAULTS, FONTS, lookSchema, RADII, type Look } from './look-options'

// How the whole site looks: a few choices that become the CSS variables the
// blocks are drawn with, and the owner's own CSS after them. Read on every
// public page, kept like a page is, and dropped from every kept page on a save
// (the `settings` tag).

export { DEFAULTS, FONTS, lookSchema, RADII, SCHEMES, type Look } from './look-options'

/** Kept answers the settings are in: every public page's. */
export const SETTINGS = 'settings'
const columns = {
  name: settings.name,
  logo: settings.logo,
  favicon: settings.favicon,
  shareImage: settings.shareImage,
  accent: settings.accent,
  font: settings.font,
  radius: settings.radius,
  scheme: settings.scheme,
  menu: settings.menu,
  footerText: settings.footerText,
  footerLinks: settings.footerLinks,
  css: settings.css,
}

/** The site's settings, or the template's own look before the first save. */
export const siteSettings = cache(
  async (): Promise<Look> => {
    const [row] = await database().select(columns).from(settings).where(eq(settings.id, 'site'))
    const checked = row && lookSchema.safeParse(row)
    return checked?.success ? checked.data : DEFAULTS
  },
  { key: 'settings', revalidate: 3600, tags: [SETTINGS] },
)

export type SavedLook = { saved: Look } | { refused: string; field?: string }

/**
 * Saves the settings for everyone at once. The custom CSS is the owner's
 * alone: it runs on every page, so a member's save keeps it as it was.
 */
export async function saveSettings(typed: Look, by: Member): Promise<SavedLook> {
  const checked = lookSchema.safeParse(typed)
  if (!checked.success) {
    const issue = checked.error.issues[0]
    return { refused: issue.message, field: issue.path.join('.') }
  }
  const look = checked.data
  const before = await siteSettings()
  if (look.css !== before.css && !by.roles.includes('owner')) {
    return { refused: 'Only the app’s owner can change the custom CSS.', field: 'css' }
  }
  const [saved] = await database()
    .insert(settings)
    .values({ id: 'site', ...look })
    .onConflictDoUpdate({ target: settings.id, set: { ...look, updatedAt: new Date() } })
    .returning(columns)
  await changed(SETTINGS)
  return { saved: saved as Look }
}

/** Words that read on the accent: dark on a light colour, light on a dark one. */
function onAccent(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const c = parseInt(hex.slice(at, at + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  // white on most accents, as buttons usually are; dark on a pale one
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? '#111' : '#fff'
}

/**
 * The settings as CSS variables, over the template's (styles.css): '' when
 * nothing differs from it. `html:root` so it wins over both of the template's
 * palettes, light and dark, wherever the browser puts it.
 */
export function themeCss(look: Look): string {
  const vars: string[] = []
  const accent = look.accent.toLowerCase()
  if (/^#[0-9a-f]{6}$/.test(accent)) vars.push(`--primary:${accent}`, `--primary-foreground:${onAccent(accent)}`, `--ring:${accent}`)
  const font = FONTS[look.font] ?? FONTS.default
  if (font.text) vars.push(`--site-font:${font.text}`, `--site-display:${font.headings}`, `--site-display-weight:${font.weight}`)
  const radius = RADII[look.radius]?.value
  if (radius) vars.push(`--radius:${radius}`)
  return vars.length ? `html:root{${vars.join(';')}}` : ''
}

/** The theme and the owner's CSS as one sheet, for the editor's canvas and the previews. */
export const siteCss = (look: Look) => [themeCss(look), safeCss(look.css)].filter(Boolean).join('\n')

/**
 * The owner's CSS, made safe to put in a <style>: a `<` is the only way out
 * of one (`</style>`), and CSS has no use for it outside a string - where
 * `\3c ` is the same character.
 */
export function safeCss(css: string): string {
  return css.replaceAll('<', '\\3c ')
}
