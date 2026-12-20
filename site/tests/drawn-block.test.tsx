import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, expect, mock, test } from 'bun:test'
import type { BlockSpec } from '@/blocks/spec'

// The canvas in the browser: React effects run, the server's drawing is faked.
beforeAll(() => GlobalRegistrator.register())
afterAll(() => GlobalRegistrator.unregister())

mock.module('@/server/editor', () => ({
  drawBlock: async ({ props }: { props: { text: string } }) => ({ data: <h2>{props.text}</h2> }),
}))

const spec = { label: 'Heading', group: 'Text', fields: { text: { type: 'text', label: 'Text' } }, start: { text: '' } } as unknown as BlockSpec

test('a block the page did not arrive with is drawn, not left as a placeholder', async () => {
  const { act } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { DrawnBlock } = await import('@/editor/drawn-block')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

  // a draft kept in the browser: nothing drawn for it when the page loaded
  const where = document.createElement('div')
  const root = createRoot(where)
  await act(async () => root.render(<DrawnBlock type="heading" spec={spec} props={{ text: 'From the draft' }} />))
  await act(() => new Promise((done) => setTimeout(done, 300)))

  expect(where.querySelector('h2')?.textContent).toBe('From the draft')
  expect(where.querySelector('.animate-pulse')).toBeNull()
  await act(async () => root.unmount())
})

test('a block saved before one of its fields existed finds what the page drew for it', async () => {
  const { drawingKey } = await import('@/blocks/spec')
  const grown = { ...spec, fields: { ...spec.fields, highlight: { type: 'text', label: 'Highlight' } }, start: { text: '', highlight: '' } } as unknown as BlockSpec
  // the page draws the stored block; the canvas gets it with Puck's defaults filled in
  expect(drawingKey('heading', grown, { text: 'Hi' })).toBe(drawingKey('heading', grown, { ...grown.start, text: 'Hi' }))
})
