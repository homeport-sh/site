// The whole app as it is deployed, without a port or a browser, against a
// real Postgres: TEST_DATABASE_URL, or site_test on localhost
// (createdb site_test). Its tables are dropped first.
import { beforeAll, describe, expect, test } from 'bun:test'
import { join as path } from 'node:path'
import { SQL } from 'bun'
import { installVersionSource } from '@rsc-kit/core/changed'
import { createTestApp } from '@rsc-kit/core/testing'
import { blocks, check, specs } from '../src/blocks'
import { drawingKey } from '../src/blocks/spec'
import { dropDraft, keepDraft, readDraft } from '../src/editor/draft'
import { fitted } from '../src/editor/shrink'
import { href, imageSrc } from '../src/lib/href'
import { deleteImage } from '../src/site/images'
import { bucketOf } from '../src/site/storage'
import { layouts } from '../src/site/layouts'
import { createPage, deletePage, savePage, slugRefusal } from '../src/site/pages'
import { join } from '../src/site/signups'
import { versions } from '../src/versions'
import { homeportUser, strangerUser } from './homeport-user'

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

/** What homeport's edge adds to a team member's request to /admin. */
const signedIn = (token = homeportUser()) => ({ 'homeport-user': token })

const hero = (heading: string) => [{ type: 'hero', props: { id: 'hero-1', eyebrow: '', heading, lead: '', align: 'left' } }]
const draft = (slug: string, heading: string, published = true) => ({ slug, title: heading, description: '', published, content: hero(heading) })
async function made(slug: string, heading: string, published = true) {
  const result = await createPage(draft(slug, heading, published))
  if (!('page' in result)) throw new Error(result.refused)
  return result.page
}

beforeAll(async () => {
  if (!new URL(url).pathname.endsWith('_test')) throw new Error(`refusing to empty ${new URL(url).pathname}: not a _test database`)
  await db.unsafe('drop schema if exists public cascade; create schema public').simple()
  app = await createTestApp()
  installVersionSource(versions)
}, 120_000)

describe('migrate', () => {
  test('makes the tables and one home page; a second run changes nothing', async () => {
    const first = await migrate()
    expect(first.err).toBe('')
    expect(first.code).toBe(0)
    expect((await migrate()).code).toBe(0)

    expect(await db`select slug, title, published from pages`).toEqual([{ slug: 'home', title: 'Acme Rockets', published: true }])
  })
})

describe('a page', () => {
  test('home is drawn at /, with its title, description and form', async () => {
    const res = await app.fetch('/')
    expect(res.status).toBe(200)
    const html = await res.text()
    expect(html).toContain('<title>Acme Rockets</title>')
    expect(html).toContain('content="Small rockets, launched weekly."')
    const markup = await app.markup('/')
    expect(markup).toContain('Acme Rockets</h1>')
    expect(markup).toContain('name="email"')
    expect(markup).toContain('name="homepage"') // the bot trap
  })

  test('is one copy for everyone, kept by the edge and named so a save can drop it', async () => {
    const res = await app.fetch('/')
    expect(res.headers.get('cache-control')).toContain('s-maxage=3600')
    expect(res.headers.get('set-cookie')).toBeNull()
  })

  test('sends no editor code', async () => {
    const html = await (await app.fetch('/')).text()
    const scripts = [...html.matchAll(/\/assets\/[\w.-]+\.js/g)].map(([src]) => src)
    expect(scripts.length).toBeGreaterThan(0)
    for (const src of new Set(scripts)) expect(await (await app.fetch(src)).text()).not.toMatch(/DraggableComponent|puck-/i)
  })

  test('an address with no page, a draft, /home and junk are all a 404', async () => {
    await made('hidden', 'Not yet', false)
    for (const at of ['/nothing', '/hidden', '/home', '/Not%20A%20Page', '/a/%2e%2e/b']) {
      const res = await app.fetch(at)
      // kept for a moment, so a scanner's tries don't each reach the app
      expect([at, res.status, res.headers.get('cache-control')]).toEqual([at, 404, expect.stringContaining('s-maxage=')])
    }
  })

  test('a save is on the site at once, and a moved page leaves its old address', async () => {
    const page = await made('about/team', 'Before')
    expect(await app.markup('/about/team')).toContain('Before')

    const saved = await savePage(page.id, page.version, draft('about/us', 'After'))
    expect(saved).toMatchObject({ page: { version: 2 } })
    expect(await app.markup('/about/us')).toContain('After')
    expect((await app.fetch('/about/team')).status).toBe(404)

    await deletePage(page.id)
    expect((await app.fetch('/about/us')).status).toBe(404)
  })

  test('a save over a newer version, or onto a taken address, is refused', async () => {
    const page = await made('one', 'One')
    await made('two', 'Two')
    expect(await savePage(page.id, 0, draft('one', 'Stale'))).toMatchObject({ refused: expect.stringContaining('saved somewhere else') })
    expect(await savePage(page.id, 1, draft('two', 'One'))).toMatchObject({ field: 'slug' })
    expect(await createPage(draft('two', 'Again'))).toMatchObject({ field: 'slug' })
    expect(await app.markup('/one')).toContain('One')
  })

  test('cannot take an address the app uses', () => {
    for (const slug of ['admin', 'admin/x', 'api/x', '', '/x', 'x/', 'A', 'x//y', '../x']) expect([slug, slugRefusal(slug) !== null]).toEqual([slug, true])
    for (const slug of ['home', 'administration', 'a-1/b', 'login']) expect([slug, slugRefusal(slug)]).toEqual([slug, null])
  })
})

describe('the admin', () => {
  const pages = async () => {
    const [{ id }] = await db`select id from pages limit 1`
    return ['/admin', '/admin/pages', '/admin/signups', '/admin/pages/new', `/admin/pages/${id}`, '/admin/signups/export']
  }

  test('is closed without homeport saying who it is, on every page', async () => {
    for (const at of await pages()) {
      const res = await app.fetch(at, { redirect: 'manual' })
      expect([at, res.status]).toEqual([at, 401])
      expect(await res.text()).not.toContain('Sign-ups')
    }
  })

  test('is closed to a token homeport did not sign, an old one, or junk', async () => {
    const past = Math.floor(Date.now() / 1000) - 1
    const forged = homeportUser().split('.')
    for (const token of [
      strangerUser(),
      homeportUser({ exp: past }),
      homeportUser({}, { alg: 'none' }),
      `${forged[0]}.${Buffer.from('{"sub":"x","exp":9999999999}').toString('base64url')}.${forged[2]}`,
      'not.a.token',
      '',
    ]) {
      const res = await app.fetch('/admin/pages', { headers: signedIn(token), redirect: 'manual' })
      expect([token, res.status]).toEqual([token, 401])
    }
  })

  test("opens for the app's team: the lists, a new page, the editor, the export", async () => {
    const [{ id }] = await db`select id from pages where slug = 'home'`
    for (const headers of [signedIn(), signedIn(homeportUser({ roles: ['member'], name: 'Grace' }))]) {
      for (const [at, shows] of [
        ['/admin', 'Sign-ups'],
        ['/admin/pages', 'Acme Rockets'],
        ['/admin/pages/new', 'Start from'],
        [`/admin/pages/${id}`, 'Small rockets'],
        ['/admin/signups/export', 'Email'],
      ]) {
        const res = await app.fetch(at, { headers })
        expect([at, res.status]).toEqual([at, 200])
        expect(await res.text()).toContain(shows)
      }
    }
    expect((await app.fetch('/admin/pages/nothing', { headers: signedIn() })).status).toBe(404)
  })

  test('there is no sign-in page of its own', async () => {
    expect((await app.fetch('/login')).status).toBe(404)
  })

  test('only the sign-up form is open to strangers', async () => {
    expect((await app.actions()).filter((a) => a.standing === 'public' && a.file.startsWith('src/server')).map((a) => a.name)).toEqual([])
    const probe = await app.anonymous()
    expect(probe.passed).toEqual([])
    expect(probe.errored).toEqual([])
  })
})

describe('blocks', () => {
  test('every one accepts what it starts as, and its fields are its data', () => {
    for (const [type, block] of Object.entries(blocks)) {
      expect(block.schema.parse(block.start)).toEqual(block.start)
      expect([type, Object.keys(block.fields).sort()]).toEqual([type, Object.keys(block.start).sort()])
    }
  })

  test('every layout is made of them', () => {
    for (const { content } of Object.values(layouts)) expect(check(content('Title', 'Line'))).toHaveProperty('content')
  })

  test('what a block does not declare is dropped, and an unknown one refused', () => {
    expect(check([{ type: 'text', props: { id: 'a', heading: 'x', body: '', extra: 1 } }])).toEqual({
      content: [{ type: 'text', props: { id: 'a', heading: 'x', body: '' } }],
    })
    expect(check([{ type: 'constructor', props: { id: 'a' } }])).toEqual({ refused: 'constructor' })
    expect(check([{ type: 'text', props: { id: 'a', heading: 'x'.repeat(121) } }])).toEqual({ refused: 'Text' })
  })

  test('a drawing is named by the data, whatever order it is in', () => {
    const spec = specs().text
    expect(drawingKey('text', spec, { body: 'b', heading: 'a', id: '1' })).toBe(drawingKey('text', spec, { id: '2', heading: 'a', body: 'b' }))
    expect(drawingKey('text', spec, { heading: 'a' })).not.toBe(drawingKey('text', spec, { heading: 'b' }))
  })
})

describe('images', () => {
  test('reads the public bucket homeport attaches, by the names it sets', () => {
    const set = {
      AWS_PUBLIC_BUCKET: 'b', AWS_PUBLIC_ENDPOINT: 'https://s3.example', AWS_PUBLIC_DEFAULT_REGION: 'auto',
      AWS_PUBLIC_ACCESS_KEY_ID: 'k', AWS_PUBLIC_SECRET_ACCESS_KEY: 's', AWS_PUBLIC_URL: 'https://files.example/',
    }
    expect(bucketOf(set)).toEqual({ bucket: 'b', endpoint: 'https://s3.example', region: 'auto', accessKeyId: 'k', secretAccessKey: 's', url: 'https://files.example' })
    // a private bucket's names are not where images go: anyone may read them
    expect(bucketOf({ AWS_BUCKET: 'b', AWS_ENDPOINT: 'https://s3.example', AWS_ACCESS_KEY_ID: 'k', AWS_SECRET_ACCESS_KEY: 's', AWS_URL: 'https://x' })).toBeNull()
    expect(bucketOf({ ...set, AWS_PUBLIC_URL: undefined })).toBeNull()
  })

  test('a photo is sent no wider or taller than a screen shows, and a small one as it is', () => {
    expect(fitted(6000, 4000)).toEqual([2400, 1600])
    expect(fitted(3000, 6000)).toEqual([1200, 2400])
    expect(fitted(800, 600)).toEqual([800, 600])
    expect(fitted(9000, 1)).toEqual([2400, 1])
  })

  test('one a page shows is not deleted, and says which page; one no page shows is', async () => {
    const url = 'https://images.example/uploads/cat'
    const [{ id }] = await db`insert into images (url, name) values (${url}, 'cat.webp') returning id`
    const result = await createPage({
      ...draft('cats', 'Our cats', false),
      content: [{ type: 'image', props: { id: 'image-1', src: url, alt: '', caption: '' } }],
    })
    if (!('page' in result)) throw new Error(result.refused)
    await expect(deleteImage(id)).rejects.toThrow('“Our cats” shows this image. Take it off that page first.')
    expect(await db`select 1 from images where id = ${id}`).toHaveLength(1)
    await deletePage(result.page.id)
    await deleteImage(id)
    expect(await db`select 1 from images where id = ${id}`).toHaveLength(0)
    // gone already: nothing to do
    await deleteImage(id)
  })
})

describe('links an editor types', () => {
  test('a browser is never given one it would run', () => {
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', '//evil.example', '/\\evil.example', '']) expect([bad, href(bad)]).toEqual([bad, null])
    expect(href('example.com/pricing')).toBe('https://example.com/pricing')
    expect(href('/about')).toBe('/about')
    expect(imageSrc('data:image/svg+xml,x')).toBeNull()
  })
})

describe("the editor's draft", () => {
  /** A browser's localStorage, or one that refuses everything (full, or private browsing). */
  const storage = (refuses = false) => {
    const kept = new Map<string, string>()
    const no = () => {
      throw new Error('QuotaExceededError')
    }
    return {
      kept,
      getItem: (key: string) => (refuses ? no() : (kept.get(key) ?? null)),
      setItem: (key: string, value: string) => (refuses ? no() : void kept.set(key, value)),
      removeItem: (key: string) => (refuses ? no() : void kept.delete(key)),
    }
  }
  const opened = { root: { props: { title: 'Home' } }, content: [] }
  const edited = { root: { props: { title: 'Home' } }, content: hero('Edited, not saved') }

  test('an edit is kept for its page alone, and given back after a reload', () => {
    const store = storage()
    keepDraft(store, 'page-1', 3, edited)
    expect(readDraft(store, 'page-1', opened)).toMatchObject({ version: 3, data: edited })
    expect(readDraft(store, 'page-2', opened)).toBeNull()
  })

  test('is gone once saved, or when it is what the page already is', () => {
    const store = storage()
    keepDraft(store, 'page-1', 3, edited)
    dropDraft(store, 'page-1')
    expect(readDraft(store, 'page-1', opened)).toBeNull()

    keepDraft(store, 'page-1', 3, opened)
    expect(readDraft(store, 'page-1', opened)).toBeNull()
    expect(store.kept.size).toBe(0)
  })

  test('one it cannot read is dropped, and a browser that keeps nothing breaks nothing', () => {
    const store = storage()
    keepDraft(store, 'page-1', 3, edited)
    const [key] = store.kept.keys()
    store.kept.set(key, '{not json')
    expect(readDraft(store, 'page-1', opened)).toBeNull()
    expect(store.kept.has(key)).toBe(false)

    const full = storage(true)
    expect(() => keepDraft(full, 'page-1', 3, edited)).not.toThrow()
    expect(readDraft(full, 'page-1', opened)).toBeNull()
    expect(() => dropDraft(full, 'page-1')).not.toThrow()
  })
})

describe('joining', () => {
  test('keeps an address once, lowercased', async () => {
    await join('  Ada@Example.com ')
    await join('ada@example.com')
    expect(await db`select email from signups`).toEqual([{ email: 'ada@example.com' }])
  })
})
