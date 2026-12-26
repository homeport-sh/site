'use client'

import { useState } from 'react'
import Link from '@rsc-kit/core/Link'
import type { CustomFieldProps } from '@rsc-kit/press'
import { shrink } from '@/editor/shrink'

/** The Images form's picture: shrunk in the browser, then sent through press's own upload. */
export function ImageUpload({ value, onChange, name, label, error, disabled, upload }: CustomFieldProps<string>) {
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function send(file: File) {
    setSending(true)
    setProblem(null)
    try {
      const small = await shrink(file)
      const sent = small === file ? file : new File([small], file.name.replace(/\.\w+$/, '') + (small.type === 'image/webp' ? '.webp' : '.jpg'), { type: small.type })
      onChange((await upload(sent)).url)
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : 'The upload did not finish. Try again.')
    }
    setSending(false)
  }

  const shown = problem ?? error
  return (
    <div className="grid gap-2 text-sm">
      {value && <img src={value} alt="" className="max-h-40 w-fit rounded border object-contain" />}
      <input
        id={name}
        aria-label={label}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
        disabled={disabled || sending}
        aria-invalid={shown ? true : undefined}
        className="text-sm file:mr-3 file:rounded-md file:border file:bg-transparent file:px-3 file:py-1.5"
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file) void send(file)
        }}
      />
      {!value && (
        <Link href="/admin/photos" className="w-fit text-muted-foreground underline underline-offset-4">
          Add several at once
        </Link>
      )}
      {sending && <p className="text-muted-foreground">Uploading…</p>}
      {shown && <p className="text-destructive">{shown}</p>}
    </div>
  )
}
