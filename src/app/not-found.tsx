import type { Metadata } from '@rsc-kit/core/metadata'

export const metadata: Metadata = { title: 'Page not found' }

export default function NotFound() {
  return (
    <main className="mx-auto grid min-h-dvh max-w-3xl content-center px-5">
      <h1 className="font-display text-5xl">Page not found</h1>
      <p className="mt-4 text-muted-foreground">
        There is nothing at this address. <a href="/" className="underline underline-offset-4">Go to the front page</a>.
      </p>
    </main>
  )
}
