import { mock } from 'bun:test'

// The build honours this import and resolves it to nothing on the server;
// the real package throws when imported, which is what a test would hit.
mock.module('server-only', () => ({}))
mock.module('client-only', () => ({}))

// The app under test: its own database (dropped and made again by the tests),
// and the name the new-app page would have asked for.
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://localhost:5432/waitlist_test'
process.env.SITE_TITLE = 'Acme Rockets'
process.env.SITE_TAGLINE = 'Small rockets, launched weekly.'
