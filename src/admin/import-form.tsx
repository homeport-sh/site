'use client'

import { useEffect, useState } from 'react'
import { refresh } from '@rsc-kit/core/router'
import { useAction } from '@rsc-kit/core/useAction'
import type { Kind } from '@/db/schema'
import { several } from '@/lib/several'
import { findOldSite, goOnImport, publishImported, startImport, stopImport } from '@/server/import'
import { mainButton, quietButton, Said } from './page-actions'

const again = () => void refresh()

/** The address, what is there, then the import. */
export function StartImport({ again: before }: { again: boolean }) {
  const [address, setAddress] = useState('')
  const [left, setLeft] = useState<Kind[]>([])
  const look = useAction(findOldSite)
  const start = useAction(startImport, { onSuccess: again })
  const seen = look.result?.data
  const site = seen && 'found' in seen ? seen : null
  const refused = seen && 'refused' in seen ? seen.refused : null
  const kinds = site ? (['post', 'page'] as const).filter((kind) => site.found[kind]) : []
  const wanted = kinds.filter((kind) => !left.includes(kind))
  return (
    <div className="grid gap-4">
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          look.execute({ address })
        }}
      >
        <label htmlFor="old-site" className="font-medium">
          {before ? 'Bring what is new, or another site' : 'Your WordPress site’s address'}
        </label>
        <div className="flex gap-2">
          <input
            id="old-site"
            value={address}
            onChange={(event) => {
              setAddress(event.target.value)
              look.reset()
              start.reset()
            }}
            placeholder="example.com"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            required
            className="min-w-0 flex-1 rounded-md border bg-transparent px-3 py-1.5"
          />
          <button type="submit" disabled={look.isPending || start.isPending} className={quietButton}>
            {look.isPending ? 'Looking…' : 'Look'}
          </button>
        </div>
        <Said text={refused ?? look.result?.validationErrors?.address?.[0] ?? look.result?.serverError} />
      </form>
      {site && (
        <section className="grid gap-3 rounded-md border p-4">
          <h2 className="font-medium">{site.name}</h2>
          {kinds.length === 0 && <p>It shows no posts or pages.</p>}
          {kinds.map((kind) => (
            <label key={kind} className="flex items-center gap-2">
              <input type="checkbox" checked={!left.includes(kind)} onChange={() => setLeft((all) => (all.includes(kind) ? all.filter((it) => it !== kind) : [...all, kind]))} />
              {several(site.found[kind] ?? 0, kind)}
            </label>
          ))}
          <p className="text-sm text-muted-foreground">
            {site.before && 'What came before stays as it is: only what is new comes. '}
            Text, pictures, dates and links come over, and old addresses lead to the new ones. Menus, forms, comments, shop products and the design do not. Bring only a site that is yours.
          </p>
          <div className="flex items-center gap-3 text-sm">
            <button type="button" disabled={start.isPending || wanted.length === 0} onClick={() => start.execute({ address: site.home, kinds: wanted })} className={mainButton}>
              {start.isPending ? 'Starting…' : 'Bring them here'}
            </button>
            <Said text={start.result?.data?.refused ?? start.result?.serverError} />
          </div>
        </section>
      )}
    </div>
  )
}

/** Keeps the page as the import is, and stops it. */
export function Progress({ id }: { id: string }) {
  const { execute, isPending, result } = useAction(stopImport, { onSuccess: again })
  useEffect(() => {
    const every = setInterval(() => {
      if (!document.hidden) again()
    }, 5_000)
    return () => clearInterval(every)
  }, [])
  return (
    <div className="flex items-center gap-3 text-sm">
      <button type="button" disabled={isPending} onClick={() => execute({ id })} className={quietButton}>
        Stop
      </button>
      <Said text={result?.serverError} />
    </div>
  )
}

export function GoOn({ id }: { id: string }) {
  const { execute, isPending, result } = useAction(goOnImport, { onSuccess: again })
  return (
    <>
      <button type="button" disabled={isPending} onClick={() => execute({ id })} className={mainButton}>
        Go on
      </button>
      <Said text={result?.serverError} />
    </>
  )
}

export function Publish({ id, kind, label }: { id: string; kind: Kind; label: string }) {
  const { execute, isPending, result } = useAction(publishImported, { onSuccess: again })
  return (
    <>
      <button type="button" disabled={isPending} onClick={() => execute({ id, kind })} className={quietButton}>
        {isPending ? 'Publishing…' : label}
      </button>
      <Said text={result?.serverError} />
    </>
  )
}
