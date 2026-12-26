import { limiter, memoryStore, visitorKey, type RouteRateLimit } from '@rsc-kit/core/rate-limit'
import { currentUser } from '@/auth'
import { answer } from '@/mcp/server'

// More than a person's AI app needs, and an end to one stuck in a loop. Each
// copy of the app counts for itself, which is enough for that.
export const rateLimit = {
  POST: {
    limit: limiter({ name: 'mcp', max: 120, windowMs: 60_000, store: memoryStore() }),
    key: async () => (await currentUser())?.id ?? visitorKey(),
  },
} satisfies RouteRateLimit

// Where an AI app a team member connected works on the site (src/mcp).
// homeport.yaml lists /mcp under protect:, so homeport's edge asks it for a
// key and tells the app whose it is, as at /admin.
export async function POST(request: Request) {
  const user = await currentUser()
  if (!user) return new Response('Connect this address from your AI app.\n', { status: 401 })
  return answer(request, user)
}
