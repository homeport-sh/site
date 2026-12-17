'use server'

import * as z from 'zod'
import { refuse } from '@rsc-kit/core/action'
import { redirect } from '@rsc-kit/core/redirect'
import { requestClientIp } from '@rsc-kit/core/request'
import { auth } from '@/auth'
import { attempt, rateKey } from '@/lib/rate-limit'
import { publicClient } from './client'

export const signIn = publicClient
  .input(z.object({ password: z.string().min(1, 'Enter your password.').max(1000) }))
  .handler(async ({ input, fieldErrors }) => {
    const wait = attempt(`sign-in:${rateKey(requestClientIp())}`, 10)
    if (wait) refuse(`Too many attempts. Try again in ${wait} seconds.`, undefined, { status: 429, retryAfter: wait })
    if (!(await auth().attempt({ password: input.password }))) return fieldErrors({ password: 'That is not the password.' })
    redirect('/admin')
  })
