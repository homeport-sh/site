import * as z from 'zod'
import { defineBlueprint } from '@rsc-kit/press/forms'
import { shadcn } from '@rsc-kit/press/shadcn'
import { join } from '@/site/signups'

// The sign-up block's form: checked in the browser and again on the server,
// with a hidden field that catches bots (the honeypot, on by default).
export const signup = defineBlueprint({
  name: 'signup',
  form: z.object({ email: z.email().max(254) }),
  fields: { email: { label: 'Email' } },
  theme: shadcn,
  submit: 'Keep me posted',
  done: "You're on the list. We'll email you the day it opens.",
  handle: ({ email }) => join(email),
})
