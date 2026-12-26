import { Suspense } from 'react'
import Link from '@rsc-kit/core/Link'
import { connection } from '@rsc-kit/core/request'
import { Versions } from '@/admin/versions'
import { VERSIONS_KEPT } from '@/site/settings'
import { earlierLooks } from '@/site/waiting-look'

/** What the site's settings were before each change visitors saw. */
export default function LookHistoryPage() {
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Earlier site settings</h1>
        <p className="text-muted-foreground">Each time they change, the settings as they were are kept here: the last {VERSIONS_KEPT}. See the site in one, and bring it back if you want it.</p>
      </header>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Loaded />
      </Suspense>
      <p>
        <Link href="/admin/settings" className="text-sm underline underline-offset-4">
          Back to the settings
        </Link>
      </p>
    </div>
  )
}

async function Loaded() {
  await connection()
  return <Versions rows={await earlierLooks()} under="/admin/settings/history" none="None yet. The first is kept when you next change the settings." />
}
