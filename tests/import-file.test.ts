import { describe, expect, test } from 'bun:test'
import { toBlocks } from '../src/import/html'
import { asShown, batches, likelyMenu, readFiles, Unreadable } from '../src/import/file'
import { entry, wxr } from './wxr'

const nothing = { block: () => '', pictures: () => [] }

describe('a WordPress export file', () => {
  test('has posts, pages and drafts, without the bin, comments or what has a password', () => {
    const file = readFiles([
      wxr(
        entry({ id: 1, title: 'Fish &amp; <![CDATA[<em>chips</em>]]>', slug: 'fish', content: 'One ]]]]><![CDATA[> two', meta: { _thumbnail_id: '9' }, more: '<wp:comment><wp:comment_content><![CDATA[SECRET]]></wp:comment_content><wp:status>x</wp:status></wp:comment>' }) +
          entry({ id: 2, status: 'draft', date: '0000-00-00 00:00:00', link: 'https://old.example/?p=2', slug: '' }) +
          entry({ id: 3, status: 'trash' }) +
          entry({ id: 4, status: 'auto-draft' }) +
          entry({ id: 5, type: 'page', status: 'private', meta: { _thumbnail_id: '77' } }) +
          entry({ id: 6, password: 'x', content: 'HIDDEN', excerpt: 'HIDDEN' }) +
          entry({ id: 9, type: 'attachment', status: 'inherit', more: '<wp:attachment_url>http://old.example/up/fish.jpg</wp:attachment_url>' }),
      ),
    ])
    expect(file).toMatchObject({ home: 'https://old.example', name: 'Old & Co' })
    expect(file.items.map(({ number, kind, hidden, without, date }) => [number, kind, hidden, without, date])).toEqual([
      [1, 'post', false, '', '2020-05-01 10:00:00'],
      [2, 'post', true, '', ''],
      [6, 'post', false, 'password', '2020-05-01 10:00:00'],
      [5, 'page', true, '', '2020-05-01 10:00:00'],
    ])
    expect(file.items[0]).toMatchObject({ title: 'Fish & <em>chips</em>', html: '<p>One ]]> two</p>', picture: 'https://old.example/up/fish.jpg', pictureless: false })
    expect(file.items[3].pictureless).toBe(true)
    expect(JSON.stringify(file)).not.toMatch(/SECRET|HIDDEN/)
  })

  test('is read past a stray control character, and in several parts', () => {
    const file = readFiles([wxr(entry({ id: 1, content: 'a\u0008b' })), wxr(entry({ id: 2 }))])
    expect(file.items.map(({ number }) => number)).toEqual([1, 2])
    expect(() => readFiles([wxr(''), wxr('', 'https://else.example')])).toThrow('different sites')
  })

  test('says what is wrong with one that can’t be read', () => {
    const says = (text: string) => {
      try {
        readFiles([text])
      } catch (error) {
        return error instanceof Unreadable ? error.message : error
      }
    }
    expect(says('<rss><channel><title>A feed</title></channel></rss>')).toContain('isn’t a WordPress export')
    expect(says('<html><head><link></head><p>Hi</html>')).toContain('isn’t a WordPress export')
    expect(says(wxr('<item><title>x</item>'))).toContain('damaged')
    expect(says('hello')).toContain('isn’t a WordPress export')
    expect(says('PK\u0003\u0004')).toContain('ZIP')
    expect(says(wxr(entry({ id: 1 })).slice(0, -40))).toContain('stops before its end')
  })

  test('has its menus, by their main links in order: a classic theme’s and a block theme’s', () => {
    const link = (id: number, order: number, meta: Record<string, string>, title = '') =>
      entry({ id, title, type: 'nav_menu_item', order, meta, more: '<category domain="nav_menu" nicename="main"><![CDATA[Main]]></category>' })
    const { menus } = readFiles([
      wxr(
        entry({ id: 1, type: 'page', title: 'About us' }) +
          link(21, 2, { _menu_item_type: 'custom', _menu_item_object_id: '21', _menu_item_url: 'https://shop.example/' }, 'Shop') +
          link(20, 1, { _menu_item_type: 'post_type', _menu_item_object_id: '1', _menu_item_menu_item_parent: '0' }) +
          link(22, 3, { _menu_item_type: 'custom', _menu_item_menu_item_parent: '20', _menu_item_url: '/below' }, 'Below') +
          entry({
            id: 30,
            type: 'wp_navigation',
            title: 'Block menu',
            content:
              '<!-- wp:navigation-submenu {"label":"About","id":1,"url":"https://old.example/about/","kind":"post-type"} --><!-- wp:navigation-link {"label":"Below","url":"/x"} /--><!-- /wp:navigation-submenu --><!-- wp:navigation-link {"label":"R\\u0026D","url":"/rd","kind":"custom"} /-->',
          }),
      ),
    ])
    expect(menus).toEqual([
      {
        name: 'Main',
        links: [
          { label: 'About us', number: 1, url: '' },
          { label: 'Shop', number: null, url: 'https://shop.example/' },
        ],
      },
      {
        name: 'Block menu',
        links: [
          { label: 'About', number: 1, url: 'https://old.example/about/' },
          { label: 'R&D', number: null, url: '/rd' },
        ],
      },
    ])
  })

  test('starts at the menu with the most links to the site itself', () => {
    const to = (...urls: (number | string)[]) => ({ name: 'x', links: urls.map((url) => (typeof url === 'number' ? { label: 'a', number: url, url: '' } : { label: 'a', number: null, url })) })
    const of = (...menus: ReturnType<typeof to>[]) => likelyMenu({ home: 'https://old.example', menus })
    const social = to('https://a.example/', 'https://b.example/', 'https://c.example/')
    expect(of(social, to(1), to(1, '/two', 'http://www.old.example/three/'), to(1, 2, 3))).toBe(2)
    expect(of(social)).toBe(0)
    expect(of()).toBe(0)
  })

  test('is sent in parts no larger than an action takes', () => {
    const one = readFiles([wxr(entry({ id: 1 }))]).items[0]
    const of = (n: number, size: number) => Array.from({ length: n }, () => ({ ...one, html: 'x'.repeat(size) }))
    expect(batches(of(250, 1)).map((it) => it.length)).toEqual([100, 100, 50])
    expect(batches(of(3, 2_000_000)).map((it) => it.length)).toEqual([1, 1, 1])
    expect(batches([])).toEqual([])
  })
})

describe('a text as WordPress would show it', () => {
  test('typed in the older editor: blank lines part paragraphs, and lines break', () => {
    expect(asShown('One\r\ntwo\r\n\r\n<h2>Title</h2>\nThree <b>four\nfive</b>', nothing)).toBe('<p>One<br>two</p>\n<h2>Title</h2>\n<p>Three <b>four<br>five</b></p>')
    expect(asShown('<ul>\n<li>a</li>\n<li>b</li>\n</ul>', nothing)).not.toContain('<p>')
    expect(asShown('<pre>a\n\nb [caption]</pre>', nothing)).toBe('<pre>a\n\nb [caption]</pre>')
  })

  test('made of blocks: as it is, with patterns filled in and what a plugin draws said', async () => {
    const text = '<!-- wp:paragraph -->\n<p>Hi</p>\n<!-- /wp:paragraph -->\n\n<!-- wp:block {"ref":5} /-->\n<!-- wp:spacer /-->\n<!-- wp:acme/map {"a":1} /-->'
    const shown = asShown(text, { ...nothing, block: (ref) => (ref === 5 ? '<!-- wp:paragraph --><p>Shared</p><!-- /wp:paragraph -->' : '') })
    const { content, notes } = await toBlocks(shown, { link: 'https://old.example/a/', moved: () => null, old: () => false, picture: async () => ({ refused: '' }) })
    expect((content[0].props as { body?: string }).body).toBe('<p>Hi</p><p>Shared</p>')
    expect(notes).toEqual(['Something a plugin drew did not come over.'])
    // one WordPress draws itself is not a plugin's
    const own = await toBlocks(asShown('<!-- wp:latest-posts /--><!-- wp:tag-cloud /-->', nothing), { link: 'https://old.example/a/', moved: () => null, old: () => false, picture: async () => ({ refused: '' }) })
    expect(own.notes).toEqual(['2 things WordPress draws itself, such as a list of latest posts, did not come over.'])
    // one that has itself inside ends
    expect(asShown('<!-- wp:block {"ref":5} /-->', { ...nothing, block: () => '<!-- wp:block {"ref":5} /-->' })).toBe('')
  })

  test('its own shortcodes and bare video addresses are drawn', () => {
    const around = { ...nothing, pictures: (ids: number[] | null) => (ids ?? [0]).map((id) => `https://old.example/${id}.jpg`) }
    const captioned = asShown('[caption id="a" width="3"]<a href="/b"><img src="/a.jpg"></a> Words[/caption]', around)
    expect(captioned).toMatch(/<figure>\s*(?:<p>)?<a href="\/b"><img src="\/a.jpg"><\/a>[\s\S]*<figcaption>Words<\/figcaption>\s*<\/figure>/)
    expect(asShown('[gallery ids="3,4"]', around)).toMatch(/3\.jpg[\s\S]*4\.jpg/)
    expect(asShown('[gallery]', around)).toContain('/0.jpg')
    expect(asShown('See\n\nhttps://youtu.be/dQw4w9WgXcQ\n\nend', around)).toContain('<iframe src="https://youtu.be/dQw4w9WgXcQ">')
    expect(asShown('[video mp4="https://old.example/a.mp4"][/video]', around)).toContain('<video src="https://old.example/a.mp4">')
  })
})
