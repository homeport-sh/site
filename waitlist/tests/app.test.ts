// The whole app as it is deployed, without a port or a browser, against a
// real Postgres: TEST_DATABASE_URL, or waitlist_test on localhost
// (createdb waitlist_test). Its tables are dropped first.
import { beforeAll, describe, expect, test } from 'bun:test'
import { join as path } from 'node:path'
import { SQL } from 'bun'
import { createTestApp } from '@rsc-kit/core/testing'
import { join } from '../src/db'

let app: Awaited<ReturnType<typeof createTestApp>>
const url = process.env.DATABASE_URL!
const db = new SQL({ url, max: 1 })

/** `./app migrate`, from the build: what homeport runs before a release. */
async function migrate() {
  const run = Bun.spawn(['bun', path(process.cwd(), '.output/server/commands.mjs'), 'migrate'], {
    env: process.env,
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [out, err, code] = await Promise.all([new Response(run.stdout).text(), new Response(run.stderr).text(), run.exited])
  return { out, err, code }
}

beforeAll(async () => {
  if (!new URL(url).pathname.endsWith('_test')) throw new Error(`refusing to empty ${new URL(url).pathname}: not a _test database`)
  await db.unsafe('drop schema if exists public cascade; create schema public').simple()
  app = await createTestApp()
}, 120_000)

describe('migrate', () => {
  test('creates the table, and a second run changes nothing', async () => {
    const first = await migrate()
    expect(first.err).toBe('')
    expect(first.code).toBe(0)
    expect(first.out).toContain('Database up to date.')

    const second = await migrate()
    expect(second.code).toBe(0)

    const [{ count }] = await db`select count(*)::int as count from public.__drizzle_migrations`
    expect(count).toBe(1)
  })
})

describe('the page', () => {
  test("shows the product's name and line, and the form", async () => {
    const res = await app.fetch('/')
    expect(res.status).toBe(200)

    const html = await res.text()
    expect(html).toContain('<title>Acme Rockets</title>')
    expect(html).toContain('Small rockets, launched weekly.')
    expect(html).toContain('name="email"')
    expect(html).toContain('Join the waitlist')
  })

  test('carries the bot trap', async () => {
    expect(await app.markup('/')).toContain('name="homepage"')
  })

  test('is one copy for everyone, so the edge can keep it', async () => {
    const res = await app.fetch('/')
    expect(res.headers.get('cache-control')).toContain('s-maxage=3600')
    expect(res.headers.get('set-cookie')).toBeNull()
  })
})

describe('joining', () => {
  test('keeps an address once, lowercased', async () => {
    await join('  Ada@Example.com ')
    await join('ada@example.com')

    const rows = await db`select email from signups where email = 'ada@example.com'`
    expect(rows).toEqual([{ email: 'ada@example.com' }])
  })
})
