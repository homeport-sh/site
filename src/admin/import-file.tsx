'use client'

import { useState } from 'react'
import type { ActionResult } from '@rsc-kit/core/action'
import { refresh } from '@rsc-kit/core/router'
import type { Kind } from '@/db/schema'
import { batches, likelyMenu, readFiles, Unreadable, type OldFile } from '@/import/file'
import { several } from '@/lib/several'
import { closeFile, openFile, sendItems } from '@/server/import'
import { mainButton, Said } from './page-actions'

const KINDS: Kind[] = ['post', 'page']

/** What an action answered; one that did not happen is thrown. */
function answered<Data>({ data, serverError, validationErrors }: ActionResult<Data>): Data {
  if (serverError || validationErrors) throw new Error(serverError ?? 'Refused')
  return data as Data
}

/** A WordPress export file: read here, then what is brought is sent. */
export function FromFile() {
  const [file, setFile] = useState<OldFile | null>(null)
  const [said, setSaid] = useState('')
  const [left, setLeft] = useState<Kind[]>([])
  const [menu, setMenu] = useState(0)
  const [sent, setSent] = useState<number | null>(null)
  const items = (file?.items ?? []).filter(({ kind }) => !left.includes(kind))

  async function choose(chosen: File[]) {
    setFile(null)
    setSaid('')
    setLeft([])
    setMenu(0)
    if (chosen.length === 0) return
    try {
      const read = readFiles(await Promise.all(chosen.map((it) => it.text())))
      setFile(read)
      setMenu(likelyMenu(read))
    } catch (error) {
      setSaid(error instanceof Unreadable ? error.message : 'This file could not be read.')
    }
  }

  async function bring(from: OldFile) {
    setSaid('')
    setSent(0)
    try {
      const refused = await send(from)
      if (refused) setSaid(refused)
      else await refresh()
    } catch {
      setSaid('Not all of it was sent. Try again: what is here already stays.')
    }
    setSent(null)
  }

  /** Why it can't, or nothing once all of it is there. */
  async function send({ home, name, menus }: OldFile): Promise<string | undefined> {
    const open = answered(await openFile({ home, name: name.slice(0, 200), menu: (menus[menu]?.links ?? []).slice(0, 200) }))
    if ('refused' in open) return open.refused
    let done = 0
    for (const some of batches(items)) {
      answered(await sendItems({ id: open.id, items: some }))
      setSent((done += some.length))
    }
    return answered(await closeFile({ id: open.id }))?.refused
  }

  const kinds = KINDS.filter((kind) => file?.items.some((it) => it.kind === kind))
  return (
    <section className="grid gap-4 border-t pt-6">
      <div className="grid gap-2">
        <label htmlFor="old-file" className="font-medium">
          Or its export file
        </label>
        <p className="text-sm text-muted-foreground">
          For a site whose address can’t be read, or to bring its drafts and menu too. In WordPress, open Tools, then Export, and choose All content. If you get several files, choose them all.
        </p>
        <input id="old-file" type="file" accept=".xml,text/xml,application/xml" multiple disabled={sent !== null} onChange={(event) => void choose([...(event.target.files ?? [])])} className="text-sm file:mr-3 file:rounded-md file:border file:px-3 file:py-1.5" />
      </div>
      {file && (
        <div className="grid gap-3 rounded-md border p-4">
          <h2 className="font-medium">{file.name}</h2>
          {kinds.length === 0 && <p>It has no posts or pages.</p>}
          {kinds.map((kind) => {
            const all = file.items.filter((it) => it.kind === kind)
            const hidden = all.filter((it) => it.hidden).length
            return (
              <label key={kind} className="flex items-center gap-2">
                <input type="checkbox" checked={!left.includes(kind)} disabled={sent !== null} onChange={() => setLeft((now) => (now.includes(kind) ? now.filter((it) => it !== kind) : [...now, kind]))} />
                {several(all.length, kind)}
                {hidden > 0 && `, ${hidden === all.length ? 'all' : hidden} not public there`}
              </label>
            )
          })}
          {file.menus.length > 0 && (
            <label className="flex flex-wrap items-center gap-2">
              Menu
              <select value={menu} disabled={sent !== null} onChange={(event) => setMenu(Number(event.target.value))} className="rounded-md border bg-transparent px-2 py-1">
                {file.menus.map(({ name, links }, at) => (
                  <option key={at} value={at}>
                    {name} ({several(links.length, 'link')})
                  </option>
                ))}
                <option value={-1}>Leave it out</option>
              </select>
            </label>
          )}
          <p className="text-sm text-muted-foreground">
            Pictures are copied from the old site, so keep it online until this is done. A menu waits in Site settings until you put it live. Forms, comments, shop products and the design do not come. Bring only a site that is yours.
          </p>
          <div className="flex items-center gap-3 text-sm">
            <button type="button" disabled={sent !== null || items.length === 0} onClick={() => void bring(file)} className={mainButton}>
              {sent === null ? 'Bring them here' : 'Sending…'}
            </button>
            {sent !== null && <span role="status">{`${sent} of ${items.length} sent. Keep this page open.`}</span>}
          </div>
        </div>
      )}
      <Said text={said} />
    </section>
  )
}
