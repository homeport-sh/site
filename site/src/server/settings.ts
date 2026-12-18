'use server'

import { lookSchema, saveSettings as save } from '@/site/settings'
import { ownerClient } from './client'

/** The site settings page's save: anyone on the team, the custom CSS the owner alone (settings.ts). */
export const saveSettings = ownerClient.input(lookSchema).handler(async ({ input, ctx, fieldErrors }) => {
  const saved = await save(input, ctx.user)
  if ('refused' in saved) return fieldErrors({ [saved.field ?? 'name']: saved.refused })
  return saved.saved
})
