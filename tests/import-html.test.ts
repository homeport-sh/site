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

  test('nothing but a script is nothing', async () => {
    expect((await bring('<script>x</script>  ')).blocks).toBe(0)
  })
})
