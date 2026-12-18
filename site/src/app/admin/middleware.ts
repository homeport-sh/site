import { ServerAuthenticationError } from '@rsc-kit/core/errors'
import { panel } from '@/admin/panel'
import { currentUser } from '@/auth'

// homeport's edge sends only the app's team here (protect: in homeport.yaml);
// a request it didn't vouch for is refused, never shown a sign-in of the app's own.
export default async function middleware(params?: Record<string, string | undefined>) {
  if (!(await currentUser())) throw new ServerAuthenticationError()
  await panel.middleware(params)
}
