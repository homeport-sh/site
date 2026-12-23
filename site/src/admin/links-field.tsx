'use client'

import { ArrowUp, X } from 'lucide-react'
import { useState } from 'react'
import { isPageId, MAX_LINKS, type SiteLink } from '@/site/look-options'

export interface PageToLink {
  id: string
  title: string
  /** /pricing */
  at: string
  status: string
}

const box = 'h-9 min-w-0 rounded-md border border-input bg-transparent px-3 text-sm'
const icon = 'grid size-9 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-30'
const BLOG = '/blog'

type Row = SiteLink & { key: number; typed: boolean }

/** The menu's links, or the footer's: words, and a page to pick or an address to type. */
export function LinksField({ name, start, pages, error }: { name: 'menu' | 'footerLinks'; start: SiteLink[]; pages: PageToLink[]; error: (field: `${'menu' | 'footerLinks'}.${number}.${'label' | 'to'}`) => string | undefined }) {
  const [rows, setRows] = useState<Row[]>(() => start.map((link, key) => ({ ...link, key, typed: !isPageId(link.to) && link.to !== BLOG })))
  const change = (key: number, to: Partial<Row>) => setRows((all) => all.map((row) => (row.key === key ? { ...row, ...to } : row)))
  const pick = (row: Row, value: string) => {
    if (value === 'address') return change(row.key, { typed: true, to: '' })
    // a link's words start as its page's title, until they are typed
    const title = value === BLOG ? 'Blog' : pages.find(({ id }) => id === value)?.title
    change(row.key, { typed: false, to: value, ...(row.label === '' && title ? { label: title.slice(0, 60) } : {}) })
  }
  return (
    <div className="grid gap-3">
      {rows.map((row, i) => {
        const wrong = error(`${name}.${i}.label`) ?? error(`${name}.${i}.to`)
        const gone = !row.typed && isPageId(row.to) && !pages.some(({ id }) => id === row.to)
        return (
          <div key={row.key} role="group" aria-label={`Link ${i + 1}`} className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <select aria-label="Goes to" value={row.typed ? 'address' : row.to} onChange={(event) => pick(row, event.target.value)} className={`${box} w-52`}>
                {row.to === '' && !row.typed && <option value="">Pick a page</option>}
                {gone && <option value={row.to}>A page since deleted</option>}
                {pages.map(({ id, title, at, status }) => (
                  <option key={id} value={id}>
                    {title} ({at}){status === 'Live' ? '' : `: ${status.toLowerCase()}`}
                  </option>
                ))}
                <option value={BLOG}>Blog ({BLOG})</option>
                <option value="address">Another address</option>
              </select>
              {row.typed ? (
                <input name={`${name}[${i}][to]`} aria-label="Address" placeholder="example.com/shop" value={row.to} onChange={(event) => change(row.key, { to: event.target.value })} className={`${box} w-44 flex-1`} />
              ) : (
                <input type="hidden" name={`${name}[${i}][to]`} value={row.to} />
              )}
              <input name={`${name}[${i}][label]`} aria-label="Words" placeholder="Words" maxLength={60} value={row.label} onChange={(event) => change(row.key, { label: event.target.value })} className={`${box} w-36 flex-1`} />
              <span className="flex">
                <button
                  type="button"
                  aria-label={`Move link ${i + 1} up`}
                  disabled={i === 0}
                  onClick={() => setRows((all) => all.toSpliced(i - 1, 2, all[i], all[i - 1]))}
                  className={icon}
                >
                  <ArrowUp aria-hidden className="size-4" />
                </button>
                <button type="button" aria-label={`Remove link ${i + 1}`} onClick={() => setRows((all) => all.filter(({ key }) => key !== row.key))} className={icon}>
                  <X aria-hidden className="size-4" />
                </button>
              </span>
            </div>
            {wrong && (
              <p role="alert" className="text-destructive">
                {wrong}
              </p>
            )}
          </div>
        )
      })}
      {rows.length < MAX_LINKS && (
        <button
          type="button"
          onClick={() => setRows((all) => [...all, { key: Math.max(-1, ...all.map(({ key }) => key)) + 1, label: '', to: '', typed: false }])}
          className="h-9 w-fit rounded-md border px-3 text-sm hover:bg-muted"
        >
          Add a link
        </button>
      )}
    </div>
  )
}
