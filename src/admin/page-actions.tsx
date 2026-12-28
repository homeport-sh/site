'use client'

import { visit } from '@rsc-kit/core/router'
import { useAction } from '@rsc-kit/core/useAction'
import type { ActionResult } from '@rsc-kit/core/action'

export const quietButton = 'rounded-md border px-3 py-1.5 disabled:opacity-60'
export const mainButton = 'rounded-md bg-primary px-3 py-1.5 font-medium text-primary-foreground disabled:opacity-60'

/** An action that says why not, or sends the visitor on. `Seen` names what is on screen: changed since, it is refused. */
type Step<Seen> = (seen: Seen) => Promise<ActionResult<{ refused: string } | undefined>>

function useStep<Seen>(step: Step<Seen>) {
  const { execute, isPending, result } = useAction(step)
  return { execute, isPending, said: result?.data?.refused ?? result?.serverError }
}

export const Said = ({ text }: { text?: string }) => (text ? <span role="alert" className="text-destructive">{text}</span> : null)

/** What to do with changes that wait, a page's or the site settings'. */
export function WaitingActions<Seen>({ putLive, discard, seen }: { putLive: Step<Seen>; discard: Step<Seen>; seen: Seen }) {
  const live = useStep(putLive)
  const drop = useStep(discard)
  const busy = live.isPending || drop.isPending
  return (
    <>
      <Said text={live.said ?? drop.said} />
      <button type="button" disabled={busy} onClick={() => drop.execute(seen)} className={quietButton}>
        Discard
      </button>
      <button type="button" disabled={busy} onClick={() => live.execute(seen)} className={mainButton}>
        Put live
      </button>
    </>
  )
}

export function BringBack<Seen>({ bringBack, seen }: { bringBack: Step<Seen>; seen: Seen }) {
  const { execute, isPending, said } = useStep(bringBack)
  return (
    <>
      <Said text={said} />
      <button type="button" disabled={isPending} onClick={() => execute(seen)} className={mainButton}>
        Bring it back
      </button>
    </>
  )
}

/** Which page a look is shown on. */
export function PickPage({ pages, at }: { pages: { id: string; title: string }[]; at: string }) {
  return (
    <select aria-label="Page to look at" value={at} onChange={(event) => void visit(`/${location.pathname.slice(1)}?page=${event.target.value}`, { replace: true })} className="max-w-48 rounded-md border bg-transparent px-2 py-1.5">
      {pages.map(({ id, title }) => (
        <option key={id} value={id}>
          {title}
        </option>
      ))}
    </select>
  )
}
