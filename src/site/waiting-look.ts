import { desc, eq } from 'drizzle-orm'
import type { Member } from '@/auth'
import { database } from '@/db'
import { lookVersions, lookWaiting } from '@/db/schema'
import { checkedLook, cssRefusal, DEFAULTS, lookNow, saveSettings, staleLook, stepLook, type Look, type SavedLook } from './settings'

// Changes to the site's settings that wait to be put live, and what they were
// before: the same rules as a page's (waiting.ts), for the one look a site has.

// A look kept before a setting was added has the template's choice for it.

/** The changes to the settings that wait, who saved them last and when, or null. */
export async function waitingLook(): Promise<{ look: Look; by: string; at: Date } | null> {
  const [row] = await database().select({ look: lookWaiting.look, by: lookWaiting.by, at: lookWaiting.at }).from(lookWaiting)
  return row ? { ...row, look: { ...DEFAULTS, ...row.look } } : null
}

/** Keeps changes beside the settings: every page stays as it is until they are put live. */
export async function keepLookForLater(version: number, typed: Look, by: Member): Promise<SavedLook> {
  const checked = checkedLook(typed)
  if ('refused' in checked) return checked
  const { look } = checked
  const [before, held] = await Promise.all([lookNow(), waitingLook()])
  // over CSS the owner left waiting, a member still saves the rest
  if (look.css !== (held?.look ?? before.look).css && !by.roles.includes('owner')) return cssRefusal()
  return database().transaction(async (tx) => {
    const now = await stepLook(tx, version)
    if (!now) return staleLook()
    const row = { look, by: by.name, at: new Date() }
    await tx.insert(lookWaiting).values(row).onConflictDoUpdate({ target: lookWaiting.id, set: row })
    return { saved: look, version: now }
  })
}

/** Drops the changes that wait. The site stays as visitors see it. */
export async function discardLook(version: number): Promise<{ version: number } | { refused: string }> {
  return database().transaction(async (tx) => {
    const now = await stepLook(tx, version)
    if (!now) return staleLook()
    await tx.delete(lookWaiting)
    return { version: now }
  })
}

/** Makes the changes that wait how every page looks. */
export async function putLookLive(version: number, by: Member): Promise<SavedLook> {
  const held = await waitingLook()
  if (!held) return { refused: 'Nothing is waiting: these changes were put live or discarded.' }
  return saveSettings(version, held.look, by)
}

/** What the settings were, newest first: who replaced them and when. */
export async function earlierLooks() {
  return database().select({ id: lookVersions.id, by: lookVersions.by, at: lookVersions.at }).from(lookVersions).orderBy(desc(lookVersions.version))
}

/** One earlier look, or null. */
export async function earlierLook(id: string): Promise<{ look: Look; by: string; at: Date } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const [row] = await database().select({ look: lookVersions.look, by: lookVersions.by, at: lookVersions.at }).from(lookVersions).where(eq(lookVersions.id, id))
  return row ? { ...row, look: { ...DEFAULTS, ...row.look } } : null
}

/** Puts an earlier look back on the site. */
export async function bringLookBack(version: number, id: string, by: Member): Promise<SavedLook> {
  const [held, old] = await Promise.all([waitingLook(), earlierLook(id)])
  if (!old) return { refused: 'That version is no longer kept.' }
  if (held) return { refused: 'The site settings have changes waiting. Put them live or discard them first.' }
  return saveSettings(version, old.look, by)
}
