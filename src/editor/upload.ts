import { keepImage, signImage } from '@/server/editor'
import { shrink, Unreadable } from './shrink'

/** Sends a picture straight to the bucket and gives back its address there, or says why not. */
export async function upload(file: File): Promise<{ url: string } | { problem: string }> {
  try {
    const signed = (await signImage()).data
    if (!signed) throw new Error()
    const put = await fetch(signed.url, { method: 'PUT', body: await shrink(file) })
    if (!put.ok) throw new Error()
    const kept = await keepImage({ key: signed.key, name: file.name })
    return kept.data ? { url: kept.data.url } : { problem: kept.validationErrors?.image?.[0] ?? 'That file could not be kept.' }
  } catch (error) {
    if (error instanceof Unreadable) return { problem: error.message }
    return { problem: 'The upload did not finish. Try again.' }
  }
}
