'use server'

import * as z from 'zod'
import { importNow, lookOver, publishBrought, resumeImport, startImport as start, stopImport as stop } from '@/import/run'
import { hasBucket } from '@/site/storage'
import { ownerClient } from './client'

// src/app/admin/import: a WordPress site brought over, by anyone on the team.

const address = z.string().trim().min(1, 'Type your site’s address.').max(500)
const kind = z.enum(['post', 'page'])
const run = z.object({ id: z.uuid() })

export const findOldSite = ownerClient.input(z.object({ address })).handler(async ({ input }) => {
  const over = await lookOver(input.address)
  if ('refused' in over) return over
  // what came from it before is not brought again
  const now = await importNow()
  return { home: over.site.home, name: over.site.name, found: over.found, before: now?.home === over.site.home }
})

export const startImport = ownerClient.input(z.object({ address, kinds: z.array(kind).min(1) })).handler(async ({ input, ctx }) => {
  if (!hasBucket()) return { refused: 'Add public storage first, so the pictures can be copied.' }
  const started = await start(input.address, input.kinds, ctx.user)
  return 'refused' in started ? started : undefined
})

export const stopImport = ownerClient.input(run).handler(async ({ input }) => {
  await stop(input.id)
})

export const goOnImport = ownerClient.input(run).handler(async ({ input }) => {
  await resumeImport(input.id)
})

export const publishImported = ownerClient.input(run.extend({ kind })).handler(async ({ input }) => {
  await publishBrought(input.id, input.kind)
})
