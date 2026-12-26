/** The longest side an image is kept at: a full-width photo on a sharp laptop screen. */
const LONGEST = 2400

/** The size an image is kept at: its own, or scaled down to fit. */
export function fitted(width: number, height: number): [number, number] {
  const scale = Math.min(1, LONGEST / Math.max(width, height))
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}

// What a camera or an editor writes beside the picture starts with one of
// these: Exif in a JPEG and in a PNG, and Adobe's XMP in both.
const DETAILS = ['Exif\0\0', 'http://ns.adobe.com/', 'eXIf', 'XML:com.adobe.xmp'].map((mark) => new TextEncoder().encode(mark))

/** Whether a file says more than its picture shows, such as where it was taken. */
async function saysMore(file: File): Promise<boolean> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  return DETAILS.some((mark) => {
    for (let at = bytes.indexOf(mark[0]); at !== -1; at = bytes.indexOf(mark[0], at + 1)) if (mark.every((byte, i) => bytes[at + i] === byte)) return true
    return false
  })
}

/** Said to the person who picked it. */
export class Unreadable extends Error {}

/**
 * The file to send for the one that was picked: a photo of several MB becomes
 * a few hundred KB of WebP, drawn here so no server has to, and without the
 * place it was taken. The file itself where that gains nothing or the browser
 * can't read it, but only when it says nothing more than the picture; and for
 * the other types: they are small already, and may move. Safari can't write WebP, so there a photo is written as a JPEG and
 * a PNG is sent as it is.
 */
export async function shrink(file: File): Promise<Blob> {
  if (file.type !== 'image/jpeg' && file.type !== 'image/png') return file
  try {
    const picture = await createImageBitmap(file)
    const [width, height] = fitted(picture.width, picture.height)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')!.drawImage(picture, 0, 0, width, height)
    picture.close()
    const written = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85))
    // A type the browser can't write comes back as a PNG.
    let small = await written('image/webp')
    if (small?.type !== 'image/webp' && file.type === 'image/jpeg') small = await written('image/jpeg')
    if (small && (small.size < file.size || (await saysMore(file)))) return small
  } catch {
    // sent as it is, if it may be
  }
  if (await saysMore(file)) throw new Unreadable('That photo could not be opened to remove where it was taken. Save it as a new JPEG or PNG and try again.')
  return file
}
