import { Suspense } from 'react'
import type { Metadata } from '@rsc-kit/core/metadata'
import { connection } from '@rsc-kit/core/request'
import { adminReady } from '@/auth'
import { SignIn } from './sign-in'

export const metadata: Metadata = { title: 'Sign in', robots: { index: false } }

export default function Login() {
  return (
    <main className="grid min-h-dvh place-items-center px-5">
      <div className="w-full max-w-xs">
        <h1 className="mb-6 font-display text-3xl">Sign in</h1>
        <Suspense fallback={<div className="h-36" />}>
          <Password />
        </Suspense>
      </div>
    </main>
  )
}

async function Password() {
  await connection() // whether there is a password is the running app's to say
  if (adminReady()) return <SignIn />
  return (
    <p className="text-muted-foreground">
      Set the <code>ADMIN_PASSWORD</code> variable to 10 characters or more, then deploy again.
    </p>
  )
}
