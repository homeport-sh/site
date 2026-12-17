import { redirect } from '@rsc-kit/core/redirect'
import { panel } from '@/admin/panel'
import { currentUser } from '@/auth'

export default async function middleware(params?: Record<string, string | undefined>) {
  if (!(await currentUser())) redirect('/login')
  await panel.middleware(params)
}
