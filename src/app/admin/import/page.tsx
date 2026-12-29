import { Suspense } from 'react'
import Link from '@rsc-kit/core/Link'
import { connection } from '@rsc-kit/core/request'
import { FromFile } from '@/admin/import-file'
import { GoOn, Progress, Publish, StartImport } from '@/admin/import-form'
import type { Kind } from '@/db/schema'
import { importNow } from '@/import/run'
import { several } from '@/lib/several'
import { hasBucket } from '@/site/storage'

/** A WordPress site brought over, from its address or its export file. */
export default function ImportPage() {
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Move from WordPress</h1>
        <p className="text-muted-foreground">Brings a site’s posts, pages and pictures here. They come as drafts: visitors see nothing until you publish them.</p>
      </header>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Loaded />
      </Suspense>
    </div>
  )
}

type Now = NonNullable<Awaited<ReturnType<typeof importNow>>>
const KINDS: Kind[] = ['post', 'page']
const both = (n: Record<Kind, number>) => KINDS.filter((kind) => n[kind] > 0).map((kind) => several(n[kind], kind)).join(' and ')

async function Loaded() {
  await connection()
  const now = await importNow()
  if (now?.state === 'running') return <Running now={now} />
  return (
    <>
      {now && <Over now={now} />}
      {hasBucket() ? (
        <>
          <StartImport again={!!now} />
          <FromFile />
        </>
      ) : (
        <p>The pictures need public storage. Add it on this app&apos;s Storage tab in homeport (Starter and up), then come back here.</p>
      )}
    </>
  )
}

function Running({ now }: { now: Now }) {
  const listing = now.listing.post || now.listing.page
  const left = both(now.waiting)
  return (
    <section className="grid gap-3 rounded-md border p-4">
      <h2 className="font-medium">Bringing {now.name}</h2>
      <p role="status">
        {listing ? 'Looking at what is there…' : `${both(now.brought) || 'Nothing'} here so far${left ? `, ${left} to go` : ''}.`}
      </p>
      <p className="text-sm text-muted-foreground">You can close this page: it goes on by itself.</p>
      <Progress id={now.id} />
    </section>
  )
}

function Over({ now }: { now: Now }) {
  const drafts = KINDS.filter((kind) => now.drafts[kind] > 0)
  const left = both(now.waiting)
  return (
    <section className="grid gap-4 rounded-md border p-4">
      <h2 className="font-medium">{now.state === 'done' ? `${now.name} is here` : `${now.name}: stopped`}</h2>
      {now.problem && <p className="text-destructive">{now.problem}</p>}
      <p>
        {both(now.brought) || 'Nothing'} brought{left && `, ${left} to go`}. {drafts.length > 0 && 'Look at a few in Pages before you publish them.'}
      </p>
      {now.offered && (
        <p>
          Its menu, logo or icon is waiting in{' '}
          <Link href="/admin/settings" className="underline underline-offset-4">
            Site settings
          </Link>
          .
        </p>
      )}
      {now.hidden > 0 && <p>{several(now.hidden, 'draft')} of the old site {now.hidden === 1 ? 'stays a draft: publish it yourself when it is ready.' : 'stay drafts: publish each one yourself when it is ready.'}</p>}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {now.state === 'stopped' && <GoOn id={now.id} />}
        {drafts.map((kind) => (
          <Publish key={kind} id={now.id} kind={kind} label={`Publish ${several(now.drafts[kind], kind)}`} />
        ))}
      </div>
      {now.look.length > 0 && (
        <details open={now.look.length <= 10}>
          <summary className="cursor-pointer font-medium">Worth a look: {now.more ? `the first ${now.look.length}` : now.look.length}</summary>
          <ul className="mt-3 grid gap-3 text-sm">
            {now.look.map((item) => (
              <li key={`${item.kind}-${item.number}`} className="grid gap-1">
                <span>
                  {item.pageId ? (
                    <Link href={`/admin/pages/${item.pageId}`} className="underline underline-offset-4">
                      {item.title}
                    </Link>
                  ) : (
                    <a href={item.link} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                      {item.title}
                    </a>
                  )}
                  {item.state !== 'done' && <span className="text-muted-foreground"> · not brought</span>}
                </span>
                <span className="text-muted-foreground">{item.notes.join(' ')}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}
