'use client'

import { useSyncExternalStore } from 'react'

const never = () => () => {}

/** A moment in the reader's own time zone, which only their browser knows: in UTC until it says. */
export function When({ at }: { at: string }) {
  const inBrowser = useSyncExternalStore(never, () => true, () => false)
  const text = new Date(at).toLocaleString(inBrowser ? undefined : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', ...(inBrowser ? {} : { timeZone: 'UTC' }) })
  return <time dateTime={at}>{text}</time>
}
