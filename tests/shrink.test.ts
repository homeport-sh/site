import { afterEach, describe, expect, test } from 'bun:test'
import { shrink } from '../src/editor/shrink'

// A browser's picture tools, stood in for: what a redraw comes to is said here.
const real = { createImageBitmap: globalThis.createImageBitmap, document: globalThis.document }
afterEach(() => void Object.assign(globalThis, real))

/** A browser that writes `bytes` bytes for a redraw, in the types it can; `reads` false: it can't open the file. */
function browser({ bytes, writes = ['image/webp', 'image/jpeg', 'image/png'], reads = true }: { bytes: number; writes?: string[]; reads?: boolean }) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage() {} }),
    toBlob: (done: (blob: Blob) => void, type: string) => done(new Blob([new Uint8Array(bytes)], { type: writes.includes(type) ? type : 'image/png' })),
  }
  Object.assign(globalThis, {
    createImageBitmap: async () => {
      if (!reads) throw new Error('unreadable')
      return { width: 800, height: 600, close() {} }
    },
    document: { createElement: () => canvas },
  })
}

const file = (type: string, ...parts: string[]) => new File([new Uint8Array(200), ...parts, new Uint8Array(200)], 'a', { type })

describe('what is sent for a picked photo', () => {
  test('a redraw that is smaller, and otherwise the file itself', async () => {
    const photo = file('image/jpeg')
    browser({ bytes: 100 })
    expect(await shrink(photo)).toMatchObject({ size: 100, type: 'image/webp' })
    browser({ bytes: 9000 })
    expect(await shrink(photo)).toBe(photo)
  })

  test('never the file when it says more than the picture, such as where it was taken', async () => {
    for (const photo of [file('image/jpeg', 'Exif\0\0'), file('image/jpeg', 'http://ns.adobe.com/xap/1.0/'), file('image/png', 'eXIf'), file('image/png', 'XML:com.adobe.xmp')]) {
      browser({ bytes: 9000 })
      expect((await shrink(photo)).size).toBe(9000)
      // Safari writes no WebP
      browser({ bytes: 9000, writes: ['image/jpeg', 'image/png'] })
      expect(await shrink(photo)).toMatchObject({ size: 9000, type: photo.type })
      browser({ bytes: 100, reads: false })
      await expect(shrink(photo)).rejects.toThrow('could not be opened')
    }
  })

  test('one the browser can’t open is sent as it is when it says nothing more', async () => {
    const photo = file('image/jpeg')
    browser({ bytes: 100, reads: false })
    expect(await shrink(photo)).toBe(photo)
  })
})
