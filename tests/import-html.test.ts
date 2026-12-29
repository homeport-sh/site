import { describe, expect, test } from 'bun:test'
import { check } from '../src/blocks'
import { toBlocks, type Bringing } from '../src/import/html'

const old = (url: URL) => url.host === 'old.example'
const bring = async (html: string, changes: Partial<Bringing> = {}) => {
  const asked: string[] = []
  const { content, notes } = await toBlocks(html, {
    link: 'https://old.example/2023/05/hello/',
    old,
    moved: (url) => (old(url) && url.pathname === '/about/' ? `/about${url.hash}` : null),
    picture: async (src) => (asked.push(src), src.includes('gone') ? { refused: 'That address answered 404, not a picture.' } : { url: `https://bucket.example/${src.split('/').at(-1)}` }),
    ...changes,
  })
  expect(check(content)).not.toHaveProperty('refused')
  return { body: content.map((block) => String((block.props as Record<string, unknown>).body)).join('|'), blocks: content.length, notes, asked }
}

describe('a WordPress post as blocks', () => {
  test('keeps its words and lists, without its classes and scripts', async () => {
    const { body, notes } = await bring('<p class="wp-block-paragraph">Hello <strong>there</strong></p><script>alert(1)</script><ul class="wp-block-list"><li>One</li></ul>')
    expect(body).toBe('<p>Hello <strong>there</strong></p><ul><li><p>One</p></li></ul>')
    expect(notes).toEqual([])
  })

  test('text that opens with an inline tag is read as HTML', async () => {
    expect((await bring('<strong>Bold</strong> start')).body).toBe('<p><strong>Bold</strong> start</p>')
  })

  test('copies each picture once, the real one behind a lazy placeholder, over https', async () => {
    const { body, asked } = await bring(
      '<img src="data:image/gif;base64,R0lGOD" data-src="http://old.example/a.jpg" alt="A"><noscript><img src="http://old.example/a.jpg"></noscript><p><img src="/a.jpg"></p>',
    )
    expect(asked).toEqual(['https://old.example/a.jpg'])
    expect(body.match(/bucket\.example\/a\.jpg/g)).toHaveLength(2)
    expect(body).toContain('alt="A"')
  })

  test('a gallery made as a list is its pictures and their captions, not a list', async () => {
    const picture = (name: string, words = '') => `<li class="blocks-gallery-item"><figure><a href="https://old.example/x/"><img src="/up/${name}.jpg" alt="${name}"></a>${words && `<figcaption class="blocks-gallery-item__caption">${words}</figcaption>`}</figure></li>`
    const all = '<img src="https://bucket.example/a.jpg" alt="a"><p>One</p><img src="https://bucket.example/b.jpg" alt="b">'
    expect((await bring(`<figure class="wp-block-gallery columns-3"><ul class="blocks-gallery-grid">${picture('a', 'One')}${picture('b')}</ul></figure>`)).body).toBe(all)
    expect((await bring(`<ul class="wp-block-gallery columns-3">${picture('a', 'One')}${picture('b')}</ul>`)).body).toBe(all)
  })

  test('says which picture could not be copied, and leaves it where it was', async () => {
    const { body, notes } = await bring('<p>Hi</p><img src="https://old.example/gone.jpg">')
    expect(body).toContain('https://old.example/gone.jpg')
    expect(notes).toEqual(['Pictures not copied: gone.jpg (That address answered 404, not a picture).'])
  })

  test('draws an emoji as itself and drops a counter', async () => {
    const { body, asked } = await bring('<p>Hi <img class="emoji" alt="🚀" src="https://s.w.org/x.svg"><img width="1" height="1" src="https://t.example/p.gif"></p>')
    expect(body).toBe('<p>Hi 🚀</p>')
    expect(asked).toEqual([])
  })

  test('links go to the new address, and it says which stay on the old site', async () => {
    const { body, notes } = await bring('<p><a href="/about/#team">Us</a> <a href="/category/news/">News</a> <a href="/wp-content/menu.pdf">Menu</a> <a href="https://else.example/">Else</a></p>')
    expect(body).toContain('href="/about#team"')
    expect(body).toContain('href="https://old.example/category/news/"')
    expect(notes).toEqual(['A link goes to a page of the old site that is not here.', 'Files still on the old site: menu.pdf.'])
  })

  test('a video becomes a link to it, a form is said to be missing', async () => {
    const { body, notes } = await bring('<p>See</p><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ?feature=oembed"></iframe><form action="/x"><input name="a"></form><form role="search"><input></form>')
    expect(body).toContain('<a href="https://www.youtube.com/watch?v=dQw4w9WgXcQ">Watch the video</a>')
    expect(notes).toEqual(['A form did not come over. Add a contact form in its place.', 'A video became a link.'])
  })

  test('drops a shortcode nobody drew, but not brackets somebody wrote', async () => {
    const { body, notes } = await bring('<p>[contact-form-7 id="1" title="x"]</p><p>He said [sic] and [see below]</p><pre>[gallery]</pre>')
    expect(body).toBe('<p>He said [sic] and [see below]</p><pre><code>[gallery]</code></pre>')
    expect(notes).toEqual(['Something a plugin drew did not come over.'])
  })

  test('a text longer than a block holds is several, with nothing lost', async () => {
    const words = Array.from({ length: 3_000 }, (_, i) => `<p>${i} ${'word '.repeat(14).trim()}</p>`)
    const { body, blocks } = await bring(`<div class="entry">${words.join('')}</div>`)
    expect(blocks).toBeGreaterThan(1)
    expect(body.replaceAll('|', '')).toBe(words.join(''))
  })

  test('counts what a plugin drew once, not its end too', async () => {
    expect((await bring('<p>Hi</p>[some_slider id="1"]words[/some_slider]')).notes).toEqual(['Something a plugin drew did not come over.'])
  })

  test('a photo behind the top of a page is its first picture; one further down is named', async () => {
    const { body, asked, notes } = await bring(
      `<section style="color:red;background-image:url('/up/top.jpg')"><h1>Hi</h1></section><div style="background:#fff url(/up/leaf.png) no-repeat"><p>More</p></div><div style="background-image:url(data:image/gif;base64,R0)"><p>End</p></div>`,
    )
    expect(asked).toEqual(['https://old.example/up/top.jpg'])
    expect(body).toBe('<img src="https://bucket.example/top.jpg" alt=""><h2>Hi</h2><p>More</p><p>End</p>')
    expect(notes).toEqual(['Behind the text on the old page, and not here: leaf.png.'])
  })

  test('says that something was behind an Elementor page’s parts, when the page doesn’t say what', async () => {
    const { notes } = await bring(`<div class="elementor-element" data-settings="${Bun.escapeHTML('{"background_background":"classic"}')}"><p>Hi</p></div>`)
    expect(notes).toEqual(['Made with a page builder: its columns now follow one another.', 'What was behind its text, a colour or a picture, did not come over.'])
  })

  test('an Elementor video becomes a link, whether it opens over the page or in it', async () => {
    const widget = (settings: object, inside: string) => `<div class="elementor-element elementor-widget-video" data-settings="${Bun.escapeHTML(JSON.stringify(settings))}"><div class="elementor-wrapper">${inside}</div></div>`
    const box = Bun.escapeHTML(JSON.stringify({ type: 'video', url: 'https://player.vimeo.com/video/362714970?color&autopause=0' }))
    const over = await bring(widget({ video_type: 'vimeo' }, `<div data-elementor-lightbox="${box}"><img src="/up/still.jpg"></div>`))
    expect(over.body).toBe('<img src="https://bucket.example/still.jpg" alt=""><p><a href="https://vimeo.com/362714970">Watch the video</a></p>')
    expect(over.notes).toContain('A video became a link.')
    const inside = await bring(widget({ youtube_url: 'https://www.youtube.com/watch?v=XHOmBV4js_E', video_type: 'youtube' }, '<div class="elementor-video"></div>'))
    expect(inside.body).toBe('<p><a href="https://www.youtube.com/watch?v=XHOmBV4js_E">Watch the video</a></p>')
    const drawn = await bring(widget({ youtube_url: 'https://youtu.be/XHOmBV4js_E' }, '<iframe src="https://www.youtube.com/embed/XHOmBV4js_E"></iframe>'))
    expect(drawn.body.match(/Watch the video/g)).toHaveLength(1)
  })

  test('nothing but a script is nothing', async () => {
    expect((await bring('<script>x</script>  ')).blocks).toBe(0)
  })
})
