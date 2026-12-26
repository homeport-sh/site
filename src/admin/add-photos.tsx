'use client'

import { useEffect, useRef, useState } from 'react'
import { upload } from '@/editor/upload'

interface Photo {
  id: string
  file: File
  /** The picture on this device, to show while it is sent. */
  shown: string
  state: 'waiting' | 'sending' | 'added'
  problem?: string
}

/** How many are sent at once: a phone opens each photo whole to shrink it. */
const AT_ONCE = 2

/** Several photos at once, from a phone or a computer, into the site's images. */
export function AddPhotos({ accept }: { accept: string }) {
  const [photos, setPhotos] = useState<Photo[]>([])
  const queue = useRef<Photo[]>([])
  const running = useRef(0)
  const made = useRef<string[]>([])
  useEffect(() => () => made.current.forEach((url) => URL.revokeObjectURL(url)), [])

  const say = (id: string, change: Partial<Photo>) => setPhotos((all) => all.map((photo) => (photo.id === id ? { ...photo, ...change } : photo)))

  function next() {
    while (running.current < AT_ONCE) {
      const photo = queue.current.shift()
      if (!photo) return
      running.current++
      void send(photo)
    }
  }

  async function send({ id, file }: Photo) {
    say(id, { state: 'sending', problem: undefined })
    const sent = await upload(file)
    say(id, 'url' in sent ? { state: 'added' } : { state: 'waiting', problem: sent.problem })
    running.current--
    next()
  }

  function add(files: File[]) {
    const picked = files.map((file): Photo => ({ id: crypto.randomUUID(), file, shown: URL.createObjectURL(file), state: 'waiting' }))
    made.current.push(...picked.map(({ shown }) => shown))
    setPhotos((all) => [...all, ...picked])
    queue.current.push(...picked)
    next()
  }

  function again(photo: Photo) {
    say(photo.id, { problem: undefined })
    queue.current.push(photo)
    next()
  }

  const added = photos.filter(({ state }) => state === 'added').length
  const busy = photos.some(({ state, problem }) => state !== 'added' && !problem)
  return (
    <div className="grid gap-6">
      <label className="w-fit cursor-pointer rounded-md bg-primary px-5 py-3 font-medium text-primary-foreground has-focus-visible:ring-2">
        {photos.length === 0 ? 'Choose photos' : 'Choose more'}
        <input
          type="file"
          multiple
          accept={accept}
          className="sr-only"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])]
            event.target.value = ''
            add(files)
          }}
        />
      </label>
      {photos.length > 0 && (
        <p role="status">
          {added === photos.length ? `All ${added} added. They are under Images.` : `${added} of ${photos.length} added.${busy ? ' Keep this page open.' : ''}`}
        </p>
      )}
      <ul className="grid gap-3">
        {photos.map((photo) => (
          <li key={photo.id} className="flex items-center gap-3 text-sm">
            <img src={photo.shown} alt="" className="size-14 shrink-0 rounded border object-cover" />
            <div className="grid min-w-0 gap-1">
              <span className="truncate">{photo.file.name}</span>
              {photo.problem ? (
                <span className="text-destructive">{photo.problem}</span>
              ) : (
                <span className="text-muted-foreground">{{ waiting: 'Waiting', sending: 'Adding…', added: 'Added' }[photo.state]}</span>
              )}
            </div>
            {photo.problem && (
              <button type="button" className="ml-auto shrink-0 rounded-md border px-3 py-1.5" onClick={() => again(photo)}>
                Try again
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
