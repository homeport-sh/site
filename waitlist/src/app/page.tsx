import type { Metadata } from '@rsc-kit/core/metadata'
import { env } from '@/env'
import { waitlist } from '@/forms/waitlist'

// Rendered on the first visit with the app's own name, then kept and served
// to everyone (by homeport's edge), so a visit doesn't wake the app. Only a
// sign-up does.
export const revalidate = 3600
// Never at build: one template build serves every app made from it, and each
// shows its own name.
export const prerender = false

export function generateMetadata(): Metadata {
  return { title: env.SITE_TITLE, description: env.SITE_TAGLINE }
}

export default function Home() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-16">
      <section className="w-full max-w-md">
        <p className="rise mb-6 inline-flex items-center gap-2 text-xs font-medium uppercase tracking-[0.2em] text-muted-foreground">
          <span aria-hidden className="size-1.5 rounded-full bg-primary" />
          Coming soon
        </p>
        <h1 className="rise font-display text-5xl leading-[1.05] text-balance sm:text-6xl" style={{ animationDelay: '60ms' }}>
          {env.SITE_TITLE}
        </h1>
        <p className="rise mt-5 text-lg text-pretty text-muted-foreground" style={{ animationDelay: '120ms' }}>
          {env.SITE_TAGLINE}
        </p>
        <div className="rise mt-10" style={{ animationDelay: '180ms' }}>
          <waitlist.Form />
        </div>
      </section>
    </main>
  )
}
