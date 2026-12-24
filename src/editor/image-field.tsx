'use client'

import { useState } from 'react'
import { fetchQuery } from '@rsc-kit/core/queryClient'
import { keepImage, listImages, signImage } from '@/server/editor'
import { shrink } from './shrink'

type Image = { url: string; name: string }

/** An image: one sent straight to the bucket, one already there, or an address. */
export function ImageField({ value, onChange, uploads, label }: { value: string; onChange: (url: string) => void; uploads: boolean; label: string }) {
  const [state, setState] = useState<'sending' | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [library, setLibrary] = useState<Image[] | null>(null)

  async function send(file: File) {
    setState('sending')
    setProblem(null)
    try {
      const signed = (await signImage()).data
      if (!signed) throw new Error()
      const put = await fetch(signed.url, { method: 'PUT', body: await shrink(file) })
      if (!put.ok) throw new Error()
      const kept = await keepImage({ key: signed.key, name: file.name })
      if (kept.data) onChange(kept.data.url)
      else setProblem(kept.validationErrors?.image?.[0] ?? 'That file could not be kept.')
    } catch {
      setProblem('The upload did not finish. Try again.')
    }
    setState(null)
  }

  return (
    <div className="grid gap-2 text-sm">
      <span className="font-medium">{label}</span>
      {value && <img src={value} alt="" className="max-h-40 rounded border object-contain" />}
      {uploads && (
        <div className="flex gap-2">
          <label className="cursor-pointer rounded-md border px-3 py-1.5 has-focus-visible:ring-2">
            {state === 'sending' ? 'Uploading…' : 'Upload'}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
              className="sr-only"
              disabled={state === 'sending'}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void send(file)
              }}
            />
          </label>
          <button type="button" className="rounded-md border px-3 py-1.5" onClick={async () => setLibrary(library ? null : await fetchQuery(listImages))}>
            {library ? 'Close' : 'Choose one you have'}
          </button>
        </div>
      )}
      {!uploads && (
        <p className="text-muted-foreground">
          Images need public storage. Add it on this app&apos;s Storage tab in homeport (Starter and up), then upload here. Until then, paste an
          image&apos;s address below.
        </p>
      )}
      {library && (
        <div className="grid max-h-64 grid-cols-3 gap-2 overflow-auto">
          {library.length === 0 && <p className="col-span-3 text-muted-foreground">No images yet.</p>}
          {library.map((image) => (
            <button key={image.url} type="button" title={image.name} onClick={() => { onChange(image.url); setLibrary(null) }}>
              <img src={image.url} alt={image.name} loading="lazy" className="aspect-square w-full rounded border object-cover" />
            </button>
          ))}
        </div>
      )}
      <input
        aria-label={`${label} address`}
        placeholder="https://…"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-md border border-input bg-transparent px-3 py-1.5"
      />
      {problem && <p role="alert" className="text-destructive">{problem}</p>}
    </div>
  )
}
