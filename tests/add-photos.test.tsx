import { GlobalRegistrator } from '@happy-dom/global-registrator'
import { afterAll, beforeAll, expect, mock, test } from 'bun:test'

beforeAll(() => GlobalRegistrator.register())
afterAll(() => GlobalRegistrator.unregister())

// The upload is stood in for: each photo's ends when the test says.
type Sent = { url: string } | { problem: string }
const sending: { name: string; end: (sent: Sent) => void }[] = []
mock.module('@/editor/upload', () => ({
  upload: (file: File) => new Promise<Sent>((end) => void sending.push({ name: file.name, end })),
}))

test('several photos go two at a time, each says how it went, and one that failed is sent again', async () => {
  const { act } = await import('react')
  const { createRoot } = await import('react-dom/client')
  const { AddPhotos } = await import('@/admin/add-photos')
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

  const where = document.createElement('div')
  document.body.append(where)
  const root = createRoot(where)
  await act(async () => root.render(<AddPhotos accept="image/jpeg" />))

  const input = where.querySelector('input')!
  expect(input.multiple).toBe(true)
  const files = ['a.jpg', 'b.jpg', 'c.jpg'].map((name) => new File(['x'], name, { type: 'image/jpeg' }))
  Object.defineProperty(input, 'files', { value: files, configurable: true })
  await act(async () => void input.dispatchEvent(new Event('change', { bubbles: true })))
  const said = () => [...where.querySelectorAll('li')].map((li) => li.textContent)
  const status = () => where.querySelector('[role=status]')?.textContent

  expect(sending.map(({ name }) => name)).toEqual(['a.jpg', 'b.jpg'])
  expect(said()).toEqual(['a.jpgAdding…', 'b.jpgAdding…', 'c.jpgWaiting'])
  expect(status()).toBe('0 of 3 added. Keep this page open.')

  await act(async () => sending[0].end({ url: 'https://x/a' }))
  expect(sending.map(({ name }) => name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
  await act(async () => sending[1].end({ problem: 'The upload did not finish.' }))
  await act(async () => sending[2].end({ url: 'https://x/c' }))
  expect(said()).toEqual(['a.jpgAdded', 'b.jpgThe upload did not finish.Try again', 'c.jpgAdded'])
  expect(status()).toBe('2 of 3 added.')

  await act(async () => where.querySelector('li button')!.dispatchEvent(new MouseEvent('click', { bubbles: true })))
  expect(sending.at(-1)?.name).toBe('b.jpg')
  await act(async () => sending.at(-1)!.end({ url: 'https://x/b' }))
  expect(status()).toBe('All 3 added. They are under Images.')
  await act(async () => root.unmount())
})
