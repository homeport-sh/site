'use client'

import { Form } from '@rsc-kit/core/form'
import { signIn } from '@/server/session'

export function SignIn() {
  return (
    <Form action={signIn} className="grid gap-3">
      {({ pending, error, formError }) => (
        <>
          <label htmlFor="password" className="text-sm font-medium">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-invalid={error('password') ? true : undefined}
            className="h-10 rounded-md border border-input bg-transparent px-3"
          />
          {(error('password') ?? formError) && (
            <p role="alert" className="text-sm text-destructive">{error('password') ?? formError}</p>
          )}
          <button disabled={pending} className="h-10 rounded-md bg-primary text-sm font-medium text-primary-foreground disabled:opacity-60">
            {pending ? 'Signing in…' : 'Sign in'}
          </button>
        </>
      )}
    </Form>
  )
}
