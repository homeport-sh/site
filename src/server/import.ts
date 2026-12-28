'use server'

import * as z from 'zod'
import { importNow, lookOver, publishBrought, resumeImport, startImport as start, stopImport as stop } from '@/import/run'
import { endFile, fileItems, fileStart, startFile, takeItems } from '@/import/received'
import { hasBucket } from '@/site/storage'
import { ownerClient } from './client'

// src/app/admin/import: a WordPress site brought over, by anyone on the team.

const address = z.string().trim().min(1, 'Type your site’s address.').max(500)
const kind = z.enum(['post', 'page'])
const NO_BUCKET = { refused: 'Add public storage first, so the pictures can be copied.' }
const run = z.object({ id: z.uuid() })

export const findOldSite = ownerClient.input(z.object({ address })).handler(async ({ input }) => {
  const over = await lookOver(input.address)
  if ('refused' in over) return over
  // what came from it before is not brought again
  const now = await importNow()
  return { home: over.site.home, name: over.site.name, found: over.found, before: now?.home === over.site.home }
})

export const startImport = ownerClient.input(z.object({ address, kinds: z.array(kind).min(1) })).handler(async ({ input, ctx }) => {
  if (!hasBucket()) return NO_BUCKET
  const started = await start(input.address, input.kinds, ctx.user)
  return 'refused' in started ? started : undefined
})

// an export file, read in the browser: its site, its posts a few at a time, then the word to begin
export const openFile = ownerClient.input(fileStart).handler(async ({ input, ctx }) => {
  if (!hasBucket()) return NO_BUCKET
  return startFile(input, ctx.user)
})

export const sendItems = ownerClient.input(run.extend({ items: fileItems })).handler(async ({ input }) => {
  await takeItems(input.id, input.items)
})

export const closeFile = ownerClient.input(run).handler(async ({ input }) => endFile(input.id))

export const stopImport = ownerClient.input(run).handler(async ({ input }) => {
  await stop(input.id)
})

export const goOnImport = ownerClient.input(run).handler(async ({ input }) => {
  await resumeImport(input.id)
})

export const publishImported = ownerClient.input(run.extend({ kind })).handler(async ({ input }) => {
  await publishBrought(input.id, input.kind)
})
