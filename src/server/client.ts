'use server'

import { createActionClient, refuse } from '@rsc-kit/core/action'
import { currentUser } from '@/auth'

// Every action and query in this app is built from one of these clients, so
// the check runs before the body and cannot be forgotten. An action is a
// public endpoint - anyone can call it, with any arguments.

const client = createActionClient()

/** Only the app's team, as homeport's edge says (auth.ts). */
export const ownerClient = client.use(async ({ next }) => {
  const user = await currentUser()
  if (!user) return refuse('Sign in first.', undefined, { status: 401 })
  return next({ ctx: { user } })
})
