'use client'

import { useAction } from '@rsc-kit/core/useAction'
import { bringBack, discardWaiting, putLive } from '@/server/editor'

const quiet = 'rounded-md border px-3 py-1.5 disabled:opacity-60'
const main = 'rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground disabled:opacity-60'

const Said = ({ text }: { text?: string }) => (text ? <span role="alert" className="text-destructive">{text}</span> : null)

/** What to do with changes that wait. `version` is the one on screen: changed since, they are not put live. */
export function WaitingActions({ id, version }: { id: string; version: number }) {
  const live = useAction(putLive)
  const drop = useAction(discardWaiting)
  const busy = live.isPending || drop.isPending
  return (
    <>
      <Said text={live.result?.data?.refused ?? live.result?.serverError ?? drop.result?.data?.refused ?? drop.result?.serverError} />
      <button type="button" disabled={busy} onClick={() => drop.execute({ id, version })} className={quiet}>
        Discard
      </button>
      <button type="button" disabled={busy} onClick={() => live.execute({ id, version })} className={main}>
        Put live
      </button>
    </>
  )
}

export function BringBack({ id, version, earlier }: { id: string; version: number; earlier: string }) {
  const { execute, isPending, result } = useAction(bringBack)
  return (
    <>
      <Said text={result?.data?.refused ?? result?.serverError} />
      <button type="button" disabled={isPending} onClick={() => execute({ id, version, earlier })} className={main}>
        Bring it back
      </button>
    </>
  )
}
