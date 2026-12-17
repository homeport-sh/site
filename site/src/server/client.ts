'use server'

import { createActionClient } from '@rsc-kit/core/action'
import { ServerAuthenticationError } from '@rsc-kit/core/errors'
import { currentUser } from '@/auth'

// Every action and query in this app is built from one of these clients, so
// the check runs before the body and cannot be forgotten. An action is a
// public endpoint - anyone can call it, with any arguments.

const client = createActionClient()

/** Anyone may call it: signing in and out. */
export const publicClient = client.public()

/** Only the signed-in owner. */
export const ownerClient = client.use(async ({ next }) => {
  const user = await currentUser()
  if (!user) throw new ServerAuthenticationError()
  return next({ ctx: { user } })
})
