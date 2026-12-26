import { Suspense } from 'react'
import Link from '@rsc-kit/core/Link'
import { notFound } from '@rsc-kit/core/not-found'
import { Versions } from '@/admin/versions'
import { pageById } from '@/site/pages'
import { VERSIONS_KEPT } from '@/site/settings'
import { earlierVersions } from '@/site/waiting'

type Props = { params: Promise<{ id: string }> }

/** What a page was before each change visitors saw. */
export default function HistoryPage({ params }: Props) {
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-6 p-6">
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Loaded params={params} />
      </Suspense>
    </div>
  )
}

async function Loaded({ params }: Props) {
  const page = await pageById((await params).id)
  if (!page) notFound()
  const versions = await earlierVersions(page.id)
  return (
    <>
      <header>
        <h1 className="text-2xl font-semibold">Earlier versions of “{page.title}”</h1>
        <p className="text-muted-foreground">Each time what visitors see changes, the page as it was is kept here: the last {VERSIONS_KEPT}. Look at one, and bring it back if you want it.</p>
      </header>
      <Versions rows={versions} under={`/admin/pages/${page.id}/history`} none="None yet. The first is kept when you next change this page while it is on the site." />
      <p>
        <Link href={`/admin/pages/${page.id}`} className="text-sm underline underline-offset-4">
          Back to the editor
        </Link>
      </p>
    </>
  )
}
