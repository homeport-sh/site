import { and, eq, inArray, isNull, ne } from 'drizzle-orm'
import * as z from 'zod'
import type { Member } from '@/auth'
import { database } from '@/db'
import { importItems, imports } from '@/db/schema'
import { isUniqueViolation } from '@/site/pages'
import { kick } from '@/site/schedule'
import { freeAddresses, ofImport, slugFor, type Refused } from './run'
import { secure, words, type OldPage } from './wordpress'

// What a browser read from a WordPress export file (file.ts), taken a few
// posts at a time and then brought as one read from its address is. The
// import is stopped while they are sent: a page closed halfway leaves one
// that says so, and choosing the file again sends the rest.

/** What Postgres keeps as text: no NUL, and no half of a character. */
const plain = (most: number) => z.string().max(most).transform((it) => it.replaceAll('\0', '').toWellFormed())
const number = z.number().int().positive().max(2 ** 31 - 1)

export const fileStart = z.object({
  home: z
    .url({ protocol: /^https?$/ })
    .max(500)
    .transform((url) => secure(url).replace(/\/$/, '')),
  name: plain(200),
  menu: z.array(z.object({ label: plain(500), number: number.nullable(), url: plain(2000) })).max(200),
})

export const fileItems = z
  .array(
    z.object({
      kind: z.enum(['post', 'page']),
      number,
      link: plain(2000),
      slug: plain(500),
      title: plain(2000),
      html: plain(5_000_000),
      excerpt: plain(20_000),
      date: z.string().refine((it) => it === '' || (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(it) && !Number.isNaN(Date.parse(`${it.replace(' ', 'T')}Z`)))),
      picture: plain(2000),
      pictureless: z.boolean(),
      hidden: z.boolean(),
      without: z.enum(['', 'password', 'long']),
    }),
  )
  .min(1)
  .max(100)

const UNSENT = 'The file was not sent to its end. Choose it again to bring the rest.'
const BUSY = { refused: 'Another import is running. Wait for it, or stop it.' }

/** Makes ready for the posts of a site's file. */
export async function startFile({ home, name, menu }: z.output<typeof fileStart>, by: Member): Promise<{ id: string } | Refused> {
  const db = database()
  const [running] = await db.select({ id: imports.id }).from(imports).where(eq(imports.state, 'running'))
  if (running) return BUSY
  const run = { name: name || new URL(home).host, listing: { post: null, page: null }, state: 'stopped' as const, problem: UNSENT, menu: menu.length ? menu : null, by: by.name, startedAt: new Date() }
  const [{ id }] = await db.insert(imports).values({ home, root: '', ...run }).onConflictDoUpdate({ target: imports.home, set: run }).returning({ id: imports.id })
  // listed from its address, which the file is chosen in place of
  await db.delete(importItems).where(and(ofImport(id), eq(importItems.state, 'waiting'), isNull(importItems.old)))
  return { id }
}

const WITHOUT = { password: 'It has a password on the old site.', long: 'Its text is too long to bring.' }

/** Takes some of the file's posts. One brought before stays as it is. */
export async function takeItems(id: string, items: z.output<typeof fileItems>): Promise<void> {
  const db = database()
  const [it] = await db.select({ home: imports.home }).from(imports).where(and(eq(imports.id, id), eq(imports.state, 'stopped')))
  if (!it) return
  const free = await freeAddresses(id)
  const had = await db
    .select({ kind: importItems.kind, number: importItems.number, slug: importItems.slug })
    .from(importItems)
    .where(and(ofImport(id), inArray(importItems.number, items.map((one) => one.number))))
  await db.transaction(async (tx) => {
    for (const one of items) {
      const title = words(one.title)
      const old: OldPage = {
        id: one.number,
        date_gmt: one.date.replace(' ', 'T'),
        title,
        excerpt: words(one.excerpt),
        content: { rendered: one.html, protected: false },
        _embedded: one.picture,
      }
      const row = {
        importId: id,
        kind: one.kind,
        number: one.number,
        link: one.link,
        title: title.slice(0, 200).toWellFormed() || 'Untitled',
        hidden: one.hidden,
        ...(one.without
          ? { state: 'skipped' as const, notes: [WITHOUT[one.without]], old: null }
          : { state: 'waiting' as const, notes: one.pictureless ? ['Its main picture is not in the file.'] : [], old }),
      }
      const before = had.find((it) => it.kind === one.kind && it.number === one.number)
      // a draft often has no address yet: its title makes one
      const slug = before?.slug ?? free(slugFor(one.kind, it.home, { link: one.link, slug: one.slug || title, id: one.number }))
      await tx
        .insert(importItems)
        .values({ ...row, slug })
        .onConflictDoUpdate({ target: [importItems.importId, importItems.kind, importItems.number], set: row, setWhere: ne(importItems.state, 'done') })
    }
  })
}

/** All of the file is here: brings it. */
export async function endFile(id: string): Promise<Refused | undefined> {
  try {
    await database().update(imports).set({ state: 'running', problem: '' }).where(and(eq(imports.id, id), eq(imports.state, 'stopped')))
  } catch (error) {
    if (isUniqueViolation(error)) return BUSY
    throw error
  }
  await kick()
}
