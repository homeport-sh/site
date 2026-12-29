import { describe, expect, test } from 'bun:test'
import { readFiles } from '../src/import/file'
import { toBlocks } from '../src/import/html'
import { entry, wxr } from './wxr'

const BUILT = 'Made with a page builder: its columns now follow one another.'

/** A page of an export file, brought. */
async function bring(content: string, meta: Record<string, string> = {}, more = '') {
  const asked: string[] = []
  const [item] = readFiles([wxr(entry({ id: 1, type: 'page', content, meta }) + more)]).items
  const { content: blocks, notes } = await toBlocks(item.html, {
    link: 'https://old.example/a/',
    old: (url) => url.host === 'old.example',
    moved: (url) => (url.pathname === '/menu/' ? '/menu' : null),
    picture: async (src) => (asked.push(src.split('/').at(-1)!), { url: `https://bucket.example/${src.split('/').at(-1)}` }),
  })
  return { body: blocks.map((it) => (it.props as { body?: string }).body).join('|'), notes, asked }
}
const img = (name: string, alt = '') => `<img src="https://bucket.example/${name}" alt="${alt}">`

describe('a page made with Divi', () => {
  const row = (inside: string, section = '') => `[et_pb_section fb_built="1"${section}][et_pb_row][et_pb_column type="4_4"]${inside}[/et_pb_column][/et_pb_row][/et_pb_section]`

  test('its pictures, headings, buttons and texts, in their order', async () => {
    const { body, notes, asked } = await bring(
      row(
        [
          '[et_pb_fullwidth_header title="Eat %22well%22" subhead="Since 1990" button_one_text="Order" button_one_url="/menu/" logo_image_url="https://old.example/logo.png"]Come in[/et_pb_fullwidth_header]',
          '[et_pb_image src="https://old.example/a.jpg" alt="A dish" animation="left" /]',
          '[et_pb_text admin_label="Text"]One\n\nTwo[/et_pb_text]',
          '[et_pb_button button_url="/menu/" button_text="See the menu" /]',
          '[et_pb_blurb title="Fresh" image="https://old.example/b.jpg"]Every day[/et_pb_blurb]',
        ].join('\n'),
        ' background_image="https://old.example/top.jpg"',
      ),
    )
    expect(body).toBe(
      [
        img('top.jpg'),
        img('logo.png'),
        '<h2>Eat &quot;well&quot;</h2><p>Since 1990</p><p>Come in</p><p><a href="/menu">Order</a></p>',
        img('a.jpg', 'A dish'),
        '<p>One</p><p>Two</p><p><a href="/menu">See the menu</a></p>',
        img('b.jpg'),
        '<h3>Fresh</h3><p>Every day</p>',
      ].join(''),
    )
    expect(asked).toEqual(['top.jpg', 'logo.png', 'a.jpg', 'b.jpg'])
    expect(notes).toEqual([BUILT])
  })

  test('people, prices, numbers and what opens', async () => {
    const { body, notes } = await bring(
      row(
        '[et_pb_testimonial author="Ada" job_title="Chef" company_name="Co" portrait_url="https://old.example/p.jpg"]Good[/et_pb_testimonial]' +
          '[et_pb_team_member name="Bo" position="Cook" image_url="https://old.example/t.jpg" /]' +
          '[et_pb_pricing_tables][et_pb_pricing_table title="Lunch" currency="$" sum="12" per="day" button_text="Book" button_url="https://else.example/"]+ Soup[/et_pb_pricing_table][/et_pb_pricing_tables]' +
          '[et_pb_number_counter title="Happy" number="99" percent_sign="on" /]' +
          '[et_pb_toggle title="Open late?" open="on"]Yes[/et_pb_toggle]' +
          '[et_pb_slider][et_pb_slide heading="Tonight" background_image="https://old.example/s.jpg" button_text="Go" button_link="/menu/" /][/et_pb_slider]',
      ),
    )
    for (const has of ['<p>Good</p><p>Ada, Chef, Co</p>', '<h3>Bo</h3><p>Cook</p>', '<h3>Lunch</h3><p>$12/day</p><p>+ Soup</p><p><a href="https://else.example/">Book</a></p>', '<h3>99%</h3><p>Happy</p>', '<h3>Open late?</h3><p>Yes</p>', `${img('s.jpg')}<h3>Tonight</h3><p><a href="/menu">Go</a></p>`]) {
      expect(body).toContain(has)
    }
    expect(notes).toEqual([BUILT])
  })

  test('only what is really missing is said', async () => {
    const { body, notes } = await bring(
      row(
        '[et_pb_text]Hi[/et_pb_text][et_pb_blog posts_number="3" /][et_pb_video src="https://www.youtube.com/watch?v=XHOmBV4js_E" /]' +
          '[et_pb_contact_form email="a@example.com" title="Write"][et_pb_contact_field field_id="Name"]Name[/et_pb_contact_field][/et_pb_contact_form]',
      ) + row('[et_pb_text]Bye[/et_pb_text]', ' background_image="https://old.example/later.jpg"'),
    )
    expect(body).toBe('<p>Hi</p><p><a href="https://www.youtube.com/watch?v=XHOmBV4js_E">Watch the video</a></p><p>Bye</p>')
    expect(notes).toEqual([BUILT, 'A form did not come over. Add a contact form in its place.', 'Something a plugin drew did not come over.', 'A video became a link.', 'Behind the text on the old page, and not here: later.jpg.'])
  })

  test('code typed as an example is left as it is', async () => {
    expect((await bring('<pre>[et_pb_image src="https://old.example/a.jpg" /]</pre>')).asked).toEqual([])
  })
})

test('a page made with WPBakery: its pictures by number, headings, buttons and typed HTML', async () => {
  const picture = entry({ id: 7, type: 'attachment', status: 'inherit', more: '<wp:attachment_url><![CDATA[http://old.example/up/w.jpg]]></wp:attachment_url>' })
  const { body, notes } = await bring(
    `[vc_row][vc_column width="1/2"][vc_custom_heading text="Hello"][vc_single_image image="7" img_size="full"][vc_column_text]Words[/vc_column_text][vc_btn title="Go" link="url:https%3A%2F%2Fold.example%2Fmenu%2F|title:Go|target:_blank"][vc_empty_space][vc_raw_html]${btoa(encodeURIComponent('<p>Raw é</p>'))}[/vc_raw_html][vc_basic_grid post_type="post"][/vc_column][/vc_row]`,
    {},
    picture,
  )
  expect(body).toBe(`<h3>Hello</h3>${img('w.jpg')}<p>Words</p><p><a href="/menu">Go</a></p><p>Raw é</p>`)
  expect(notes).toEqual([BUILT, 'Something a plugin drew did not come over.'])
})

describe('a page made with Elementor', () => {
  const behind = (name: string, elements: object[] = []) => ({ elType: 'container', settings: { background_background: 'classic', background_image: { url: `http://old.example/${name}` } }, elements })

  test('is said to be, and has the photo behind its top', async () => {
    const data = [behind('leaf.png', [behind('top.jpg')]), behind('low.jpg'), { elType: 'container', settings: { background_image: { url: 'http://old.example/unused.jpg' } }, elements: [] }]
    const { body, notes } = await bring('<h1>Hi</h1><p>There</p>', { _elementor_edit_mode: 'builder', _elementor_data: JSON.stringify(data) })
    expect(body).toBe(`${img('top.jpg')}<h2>Hi</h2><p>There</p>`)
    expect(notes).toEqual([BUILT, 'Behind the text on the old page, and not here: leaf.png, low.jpg.'])
  })

  test('its video becomes a link, and data that can’t be read is no matter', async () => {
    const { body, notes } = await bring('<p>Hi</p>\t\t\n\t\thttps://player.vimeo.com/video/362714970\t\t\n<p>End</p>', { _elementor_edit_mode: 'builder', _elementor_data: '[{' })
    expect(body).toBe('<p>Hi</p><p><a href="https://vimeo.com/362714970">Watch the video</a></p><p>End</p>')
    expect(notes).toEqual([BUILT, 'A video became a link.'])
  })
})
