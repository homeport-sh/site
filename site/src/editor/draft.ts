// What the editor has that isn't saved yet, kept in this browser
// (localStorage) one page at a time: a reload, a closed tab, or a trip to
// homeport to sign in again gives it back. Saving drops it.

export interface DraftStore {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface Draft<T> {
  /** The page's version the edits started from. */
  version: number
  /** When they were last kept, in ms. */
  at: number
  data: T
}

const keyOf = (id: string) => `site:draft:${id}`

// A browser may keep nothing (private browsing, a full disk): the draft is a
// help, never a reason for the editor to fail.
function quietly<R>(run: () => R): R | undefined {
  try {
    return run()
  } catch {
    return undefined
  }
}

export function keepDraft<T>(store: DraftStore, id: string, version: number, data: T, at = Date.now()) {
  quietly(() => store.setItem(keyOf(id), JSON.stringify({ version, at, data } satisfies Draft<T>)))
}

export function dropDraft(store: DraftStore, id: string) {
  quietly(() => store.removeItem(keyOf(id)))
}

/** The page's draft, or null: none, unreadable, or no different from `opened` (those are dropped). */
export function readDraft<T>(store: DraftStore, id: string, opened: T): Draft<T> | null {
  const text = quietly(() => store.getItem(keyOf(id)))
  if (!text) return null
  const draft = quietly(() => JSON.parse(text) as Draft<T>)
  if (!draft || typeof draft.version !== 'number' || typeof draft.at !== 'number' || !draft.data || JSON.stringify(draft.data) === JSON.stringify(opened)) {
    dropDraft(store, id)
    return null
  }
  return draft
}
