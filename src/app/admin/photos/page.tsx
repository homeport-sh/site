import { Suspense } from 'react'
import { connection } from '@rsc-kit/core/request'
import { AddPhotos } from '@/admin/add-photos'
import { hasBucket, IMAGES } from '@/site/storage'

/** Several photos at once, made to be opened on the phone they are on. */
export default function PhotosPage() {
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Add photos</h1>
        <p className="text-muted-foreground">Pick as many as you like, from this phone or computer. They are added to Images, to use on any page.</p>
      </header>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Picker />
      </Suspense>
    </div>
  )
}

async function Picker() {
  // the storage as it is now, never as it was at build
  await connection()
  if (hasBucket()) return <AddPhotos accept={IMAGES} />
  return <p>Photos need public storage. Add it on this app&apos;s Storage tab in homeport (Starter and up), then come back here.</p>
}
