'use server'

import * as z from 'zod'
import { refuse } from '@rsc-kit/core/action'
import { redirect } from '@rsc-kit/core/redirect'
import { lookSchema, saveSettings as save } from '@/site/settings'
import { bringLookBack as restore, discardLook as discard, keepLookForLater, putLookLive as live } from '@/site/waiting-look'
import { ownerClient } from './client'

/**
 * The site settings page's two saves, by the button pressed: on the site at
 * once, or kept to be put live. Anyone on the team, the custom CSS the owner
 * alone (settings.ts).
 */
export const saveSettings = ownerClient
  .input(lookSchema.extend({ version: z.coerce.number().int(), how: z.enum(['live', 'later']) }))
  .handler(async ({ input: { version, how, ...look }, ctx, fieldErrors }) => {
    const saved = await (how === 'live' ? save : keepLookForLater)(version, look, ctx.user)
    if (!('refused' in saved)) return { version: saved.version, waiting: how === 'later' }
    return saved.field ? fieldErrors({ [saved.field]: saved.refused }) : refuse(saved.refused)
  })

const seen = z.object({ version: z.number().int() })

export const putLookLive = ownerClient.input(seen).handler(async ({ input, ctx }) => {
  const result = await live(input.version, ctx.user)
  return 'refused' in result ? { refused: result.refused } : redirect('/admin/settings')
})

export const discardLook = ownerClient.input(seen).handler(async ({ input }) => {
  const result = await discard(input.version)
  return 'refused' in result ? { refused: result.refused } : redirect('/admin/settings')
})

export const bringLookBack = ownerClient.input(seen.extend({ earlier: z.uuid() })).handler(async ({ input, ctx }) => {
  const result = await restore(input.version, input.earlier, ctx.user)
  return 'refused' in result ? { refused: result.refused } : redirect('/admin/settings')
})
