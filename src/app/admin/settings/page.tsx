import { Suspense } from 'react'
import { connection } from '@rsc-kit/core/request'
import { SettingsForm } from '@/admin/settings-form'
import { currentUser } from '@/auth'
import { pagesToLink } from '@/site/pages'
import { lookNow } from '@/site/settings'
import { hasBucket } from '@/site/storage'
import { waitingLook } from '@/site/waiting-look'

/** How the whole site looks and introduces itself. */
export default function SettingsPage() {
  return (
    <div className="mx-auto grid w-full max-w-2xl gap-6 p-6">
      <header>
        <h1 className="text-2xl font-semibold">Site settings</h1>
        <p className="text-muted-foreground">How every page looks, its menu and footer, and the card a shared link shows.</p>
      </header>
      <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>
        <Loaded />
      </Suspense>
    </div>
  )
}

async function Loaded() {
  // the settings as they are now, never as they were at build
  await connection()
  // the version first: a save in between is then refused, not written over
  const now = await lookNow()
  const [held, user, pages] = await Promise.all([waitingLook(), currentUser(), pagesToLink()])
  return <SettingsForm look={held?.look ?? now.look} version={now.version} waiting={!!held} pages={pages} owner={!!user?.roles.includes('owner')} uploads={hasBucket()} />
}
