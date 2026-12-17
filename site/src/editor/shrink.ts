/** The longest side an image is kept at: a full-width photo on a sharp laptop screen. */
const LONGEST = 2400

/** The size an image is kept at: its own, or scaled down to fit. */
export function fitted(width: number, height: number): [number, number] {
  const scale = Math.min(1, LONGEST / Math.max(width, height))
  return [Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale))]
}

/**
 * The file to send for the one that was picked: a photo of several MB becomes
 * a few hundred KB of WebP, drawn here so no server has to, and without the
 * place it was taken. The file itself where that gains nothing, where the
 * browser can't read it, and for the other types: they are small already, and
 * may move. Safari can't write WebP, so there a photo is written as a JPEG and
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
    return small && small.size < file.size ? small : file
  } catch {
    return file
  }
}
