import { Suspense } from 'react'
import Link from '@rsc-kit/core/Link'
import { notFound } from '@rsc-kit/core/not-found'
import { BringBack } from '@/admin/page-actions'
import { Previewed } from '@/admin/previewed'
import { When } from '@/admin/when'
import { bringBack } from '@/server/editor'
import { pageById } from '@/site/pages'
import { earlierVersion } from '@/site/waiting'

type Props = { params: Promise<{ id: string; version: string }> }

/** One earlier version of a page, as it was on the site. */
export default function EarlierVersionPage({ params }: Props) {
  return (
    <Suspense fallback={<p className="p-6 text-muted-foreground">Opening it…</p>}>
      <Loaded params={params} />
    </Suspense>
  )
}

async function Loaded({ params }: Props) {
  const { id, version } = await params
  const [page, old] = await Promise.all([pageById(id), earlierVersion(id, version)])
  if (!page || !old) notFound()
  return (
    <Previewed
      page={old.draft}
      bar={
        <>
          <p className="mr-auto">
            <strong>An earlier version.</strong> “{old.draft.title}”, on the site until <When at={old.at.toISOString()} />
          </p>
          <Link href={`/admin/pages/${id}/history`} className="underline underline-offset-4">
            All versions
          </Link>
          <BringBack bringBack={bringBack} seen={{ id, version: page.version, earlier: version }} />
        </>
      }
    />
  )
}
