import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { createAuth } from 'ideal-auth'
import { cache } from '@rsc-kit/core/cache'
import { cookies } from '@rsc-kit/core/request'
import { env } from './env'

// One owner, signed in with ADMIN_PASSWORD. The session is an encrypted
// cookie whose key is made from that password too, so changing the password
// signs every browser out.

const OWNER = { id: 'owner', name: 'Owner' }
const SHORTEST = 10

/** Whether there is a password to sign in with. */
export const adminReady = () => (env.ADMIN_PASSWORD ?? '').length >= SHORTEST

const digest = (text: string) => createHash('sha256').update(text).digest()

let made: ReturnType<typeof make> | undefined
function make() {
  return createAuth<typeof OWNER>({
    secret: createHmac('sha256', env.RSC_SIGNING_SECRET).update(`session:${env.ADMIN_PASSWORD ?? ''}`).digest('hex'),
    cookie: {
      get: async (name) => (await cookies()).get(name)?.value,
      set: async (name, value, options) => (await cookies()).set(name, value, options),
      delete: async (name) => (await cookies()).delete(name),
    },
    resolveUser: async (id) => (id === OWNER.id && adminReady() ? OWNER : null),
    attemptUser: async ({ password }) =>
      adminReady() && typeof password === 'string' && timingSafeEqual(digest(password), digest(env.ADMIN_PASSWORD!)) ? OWNER : null,
  })
}
export const auth = () => (made ??= make())()

/** The signed-in owner, or null. Looked up once per request. */
export const currentUser = cache(() => auth().user())
