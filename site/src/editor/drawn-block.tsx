'use client'

import { createContext, startTransition, useContext, useEffect, useState, type ReactNode } from 'react'
import { drawingKey, type BlockSpec } from '@/blocks/spec'
import { drawBlock } from '@/server/editor'

/** What the server has drawn so far, by drawingKey. Undo, redo and a copied block find theirs here. */
export type Drawings = Map<string, ReactNode>
export const DrawingsContext = createContext<Drawings>(new Map())

const PAUSE = 120

/**
 * A block on the canvas: the markup the server drew for this data. When the
 * data changes the server draws it again, and what was there stays until the
 * new one has arrived.
 */
export function DrawnBlock({ type, spec, props }: { type: string; spec: BlockSpec; props: Record<string, unknown> }) {
  const drawings = useContext(DrawingsContext)
  const key = drawingKey(type, spec, props)
  const ready = drawings.has(key)
  // The last drawing shown: none yet for a block the page did not arrive with
  // (a kept draft), so its first drawing changes this and shows.
  const [shown, setShown] = useState(ready ? key : undefined)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (ready) return
    let current = true
    const timer = setTimeout(() => {
      const data = Object.fromEntries(Object.keys(spec.fields).map((name) => [name, props[name]]))
      drawBlock({ type, props: data }).then(
        (answer) => {
          if (answer.data === undefined) {
            if (current) setFailed(true)
            return
          }
          drawings.set(key, answer.data)
          if (current) {
            startTransition(() => {
              setFailed(false)
              setShown(key)
            })
          }
        },
        () => current && setFailed(true),
      )
    }, PAUSE)
    return () => {
      current = false
      clearTimeout(timer)
    }
    // the key says everything about the data that is drawn
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready])

  const ui = ready ? drawings.get(key) : shown && drawings.get(shown)
  return (
    <>
      {ui ?? <div className="mx-auto h-24 w-full max-w-3xl animate-pulse rounded-lg bg-muted" />}
      {failed && !ready && (
        <p role="alert" className="mx-auto max-w-3xl px-5 text-sm text-destructive">
          The last change to this block could not be shown.
        </p>
      )}
    </>
  )
}
