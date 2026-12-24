import { mock } from 'bun:test'
import { publicKey } from './homeport-user'

// The build honours this import and resolves it to nothing on the server;
// the real package throws when imported, which is what a test would hit.
mock.module('server-only', () => ({}))
mock.module('client-only', () => ({}))

// The app under test: its own database (dropped and made again by the
// tests), and what the new-app page would have asked for.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://localhost:5432/site_test'
process.env.RSC_SIGNING_SECRET = 'a signing secret for the tests only'
process.env.HOMEPORT_AUTH_PUBLIC_KEY = publicKey
process.env.SITE_TITLE = 'Acme Rockets'
process.env.SITE_TAGLINE = 'Small rockets, launched weekly.'
process.env.SITE_LAYOUT = 'waitlist'
process.env.APP_URL = 'https://acme.example'

// homeport's notify URL (HOMEPORT_NOTIFY_URL): what the app posts to it is
// kept here for the tests to read
export const notices: unknown[] = []
const notify = Bun.serve({
  port: 0,
  async fetch(request) {
    notices.push(await request.json())
    return new Response(null, { status: 202 })
  },
})
process.env.HOMEPORT_NOTIFY_URL = `http://127.0.0.1:${notify.port}/v1/notify/test`
