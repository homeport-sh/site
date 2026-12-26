import { desc, eq, notInArray, sql } from 'drizzle-orm'
import { cache } from '@rsc-kit/core/cache'
import { changed } from '@rsc-kit/core/changed'
import type { Member } from '@/auth'
import { database } from '@/db'
import { lookVersions, lookWaiting, settings } from '@/db/schema'
import { DEFAULTS, FONTS, lookSchema, RADII, type Look } from './look-options'

// How the whole site looks: a few choices that become the CSS variables the
// blocks are drawn with, and the owner's own CSS after them. Read on every
// public page, kept like a page is, and dropped from every kept page on a save
// (the `settings` tag).

/** How many earlier versions of a page are kept, and of the settings. */
export const VERSIONS_KEPT = 20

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

const lookOf = (row: unknown): Look => {
  const checked = lookSchema.safeParse(row)
  return checked.success ? checked.data : DEFAULTS
}

/** The site's settings, or the template's own look before the first save. */
export const siteSettings = cache(
  async (): Promise<Look> => {
    const [row] = await database().select(columns).from(settings)
    return lookOf(row)
  },
  { key: 'settings', revalidate: 3600, tags: [SETTINGS] },
)

/** The settings and their version as they are this moment, for a save to start from. */
export async function lookNow(): Promise<{ look: Look; version: number }> {
  const [row] = await database().select({ ...columns, version: settings.version }).from(settings)
  // no row yet is the row the first save makes: the template's look, version 1
  return { look: lookOf(row), version: row?.version ?? 1 }
}

export type SavedLook = { saved: Look; version: number } | { refused: string; field?: string }

export const staleLook = () => ({ refused: 'The site settings were saved somewhere else since you opened them. Reload to see that version.' })
export const cssRefusal = () => ({ refused: 'Only the app’s owner can change the custom CSS.', field: 'css' })

export function checkedLook(typed: Look): { look: Look } | { refused: string; field: string } {
  const checked = lookSchema.safeParse(typed)
  if (checked.success) return { look: checked.data }
  const issue = checked.error.issues[0]
  return { refused: issue.message, field: issue.path.join('.') }
}

type Tx = Parameters<Parameters<ReturnType<typeof database>['transaction']>[0]>[0]

/** One more on the settings' version, if it is still the one asked for, with what else changes. Answers the new one, or undefined. */
export async function stepLook(tx: Tx, version: number, look?: Look): Promise<number | undefined> {
  await tx.insert(settings).values({ id: 'site' }).onConflictDoNothing()
  const [row] = await tx
    .update(settings)
    .set({ ...look, version: sql`${settings.version} + 1`, ...(look && { updatedAt: new Date() }) })
    .where(eq(settings.version, version))
    .returning({ version: settings.version })
  return row?.version
}

/**
 * Saves the settings for everyone at once, from the version they were opened
 * at. The custom CSS is the owner's alone: it runs on every page, so a
 * member's save keeps it as it was.
 */
export async function saveSettings(version: number, typed: Look, by: Member): Promise<SavedLook> {
  const checked = checkedLook(typed)
  if ('refused' in checked) return checked
  const { look } = checked
  const before = await lookNow()
  if (look.css !== before.look.css && !by.roles.includes('owner')) return cssRefusal()
  const now = await database().transaction(async (tx) => {
    const stepped = await stepLook(tx, version, look)
    if (!stepped) return undefined
    await tx.delete(lookWaiting)
    if (!Bun.deepEquals(before.look, look)) {
      await tx.insert(lookVersions).values({ version, look: before.look, by: by.name })
      const newest = tx.select({ id: lookVersions.id }).from(lookVersions).orderBy(desc(lookVersions.version)).limit(VERSIONS_KEPT)
      await tx.delete(lookVersions).where(notInArray(lookVersions.id, newest))
    }
    return stepped
  })
  if (!now) return staleLook()
  await changed(SETTINGS)
  return { saved: look, version: now }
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
