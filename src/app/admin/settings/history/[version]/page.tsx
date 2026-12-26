import { Suspense } from 'react'
import Link from '@rsc-kit/core/Link'
import { notFound } from '@rsc-kit/core/not-found'
import { LookPreview } from '@/admin/look-preview'
import { BringBack } from '@/admin/page-actions'
import { When } from '@/admin/when'
import { bringLookBack } from '@/server/settings'
import { lookNow } from '@/site/settings'
import { earlierLook } from '@/site/waiting-look'

type Props = { params: Promise<{ version: string }>; searchParams: Promise<URLSearchParams> }

/** The site as it is now, in the settings it had then. */
export default function EarlierLookPage(props: Props) {
  return (
    <Suspense fallback={<p className="p-6 text-muted-foreground">Opening it…</p>}>
      <Loaded {...props} />
    </Suspense>
  )
}

async function Loaded({ params, searchParams }: Props) {
  const earlier = (await params).version
  const picked = (await searchParams).get('page')
  const [{ version }, old] = await Promise.all([lookNow(), earlierLook(earlier)])
  if (!old) notFound()
  return (
    <LookPreview
      look={old.look}
      picked={picked}
      bar={
        <>
          <p className="mr-auto">
            <strong>Earlier site settings,</strong> on the site until <When at={old.at.toISOString()} />
          </p>
          <Link href="/admin/settings/history" className="underline underline-offset-4">
            All versions
          </Link>
          <BringBack bringBack={bringLookBack} seen={{ version, earlier }} />
        </>
      }
    />
  )
}
