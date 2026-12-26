'use server'

import { desc } from 'drizzle-orm'
import * as z from 'zod'
import { redirect } from '@rsc-kit/core/redirect'
import type { Member } from '@/auth'
import { check, Drawn } from '@/blocks'
import { database } from '@/db'
import { images } from '@/db/schema'
import { css } from '@/site/look-options'
import { isLive, savePage as save } from '@/site/pages'
import { bucket, hasBucket } from '@/site/storage'
import { bringBack as restore, discardWaiting as discard, keepForLater as keep, putLive as live } from '@/site/waiting'
import { ownerClient } from './client'

const moment = z.union([z.iso.datetime({ offset: true }), z.literal('')]).transform((at) => (at ? new Date(at) : null))

const props = z.object({ id: z.string().min(1).max(200) }).catchall(z.unknown())

/** A block as the site will show it, drawn here and sent as markup: the browser never has its code. */
export const drawBlock = ownerClient
  .input(z.object({ type: z.string().max(60), props: z.record(z.string(), z.unknown()) }))
  .handler(async ({ input }) => <Drawn type={input.type} props={input.props} />)

const page = z.object({
  id: z.uuid(),
  version: z.number().int(),
  title: z.string().trim().min(1, 'A page needs a title.').max(200),
  description: z.string().trim().max(300),
  shareImage: z.string().trim().max(2000),
  css,
  slug: z.string().trim(),
  published: z.boolean(),
  // ISO, as the browser picked it in its own time zone; '' for none
  publishAt: moment,
  unpublishAt: moment,
  noindex: z.boolean(),
  content: z.array(z.object({ type: z.string().max(60), props })).max(300),
})

/** Checks what the editor sent, saves it one way or the other, and answers what the editor shows next. */
async function saved({ id, version, content, ...rest }: z.output<typeof page>, user: Member, how: typeof save) {
  const checked = check(content)
  if ('refused' in checked) return { refused: `Something in the ${checked.refused} block is too long or not allowed.` }
  const result = await how(id, version, { ...rest, content: checked.content }, user)
  if ('refused' in result) return { refused: result.refused, field: result.field }
  const { version: now, slug, published } = result.page
  return { saved: { version: now, slug, published, showing: isLive(result.page) } }
}

/** Saves a page as visitors get it, at once. */
export const savePage = ownerClient.input(page).handler(({ input, ctx }) => saved(input, ctx.user, save))

/** Saves changes to a page without showing visitors: they wait to be put live. */
export const keepForLater = ownerClient.input(page).handler(({ input, ctx }) => saved(input, ctx.user, keep))

const seen = z.object({ id: z.uuid(), version: z.number().int() })
const toEditor = (id: string) => redirect(`/admin/pages/${id}`)

export const putLive = ownerClient.input(seen).handler(async ({ input: { id, version }, ctx }) => {
  const result = await live(id, version, ctx.user)
  return 'refused' in result ? { refused: result.refused } : toEditor(id)
})

export const discardWaiting = ownerClient.input(seen).handler(async ({ input: { id, version } }) => {
  const result = await discard(id, version)
  return 'refused' in result ? { refused: result.refused } : toEditor(id)
})

export const bringBack = ownerClient.input(seen.extend({ earlier: z.uuid() })).handler(async ({ input: { id, version, earlier }, ctx }) => {
  const result = await restore(id, version, earlier, ctx.user)
  return 'refused' in result ? { refused: result.refused } : toEditor(id)
})

/** Where the browser sends an image, straight to the bucket. */
export const signImage = ownerClient.handler(async () => {
  if (!hasBucket()) throw new Error("Images need public storage: add it on this app's Storage tab in homeport")
  return bucket.presign()
})

/** Checks what was sent and keeps it. Only a key signImage made. */
export const keepImage = ownerClient
  .input(z.object({ key: z.string().regex(/^rsc-tmp\/[0-9a-f-]{36}$/), name: z.string().max(300) }))
  .handler(async ({ input }) => {
    const url = await bucket.claim(input.key, { field: 'image', tenant: null, record: null })
    await database().insert(images).values({ url, name: input.name })
    return { url }
  })

/** The newest images, to pick one again. */
export const listImages = ownerClient.query(async () =>
  database().select({ url: images.url, name: images.name }).from(images).orderBy(desc(images.createdAt)).limit(60),
)
