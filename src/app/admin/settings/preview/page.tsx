import { Suspense } from 'react'
import Link from '@rsc-kit/core/Link'
import { notFound } from '@rsc-kit/core/not-found'
import { LookPreview } from '@/admin/look-preview'
import { WaitingActions } from '@/admin/page-actions'
import { When } from '@/admin/when'
import { discardLook, putLookLive } from '@/server/settings'
import { lookNow } from '@/site/settings'
import { waitingLook } from '@/site/waiting-look'

type Props = { searchParams: Promise<URLSearchParams> }

/** The site with the settings that wait, for the team to look at before visitors do. */
export default function LookPreviewPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<p className="p-6 text-muted-foreground">Opening the preview…</p>}>
      <Loaded searchParams={searchParams} />
    </Suspense>
  )
}

async function Loaded({ searchParams }: Props) {
  const picked = (await searchParams).get('page')
  // The version first: changes saved in between are then refused, not put live unseen.
  const { version } = await lookNow()
  const held = await waitingLook()
  if (!held) notFound()
  return (
    <LookPreview
      look={held.look}
      picked={picked}
      bar={
        <>
          <p className="mr-auto">
            <strong>Not on the site yet.</strong> Site settings by {held.by}, <When at={held.at.toISOString()} />
          </p>
          <Link href="/admin/settings" className="underline underline-offset-4">
            Edit
          </Link>
          <WaitingActions putLive={putLookLive} discard={discardLook} seen={{ version }} />
        </>
      }
    />
  )
}
