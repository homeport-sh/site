import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3'
import { ActionValidationError } from '@rsc-kit/core/action'
import { acceptsStored, sniff, type Storage } from '@rsc-kit/press'
import { env } from '@/env'

// Images go straight from the browser to the bucket, under rsc-tmp/ - which
// homeport empties by itself - and are copied out once their bytes have been
// checked. https://docs.rsc-kit.dev/guides/admin/uploads/

export const IMAGES = 'image/png,image/jpeg,image/webp,image/gif,image/avif'
export const LARGEST = 20 * 1024 * 1024

/** Whether this app has a bucket that can serve what is put in it. */
export const hasBucket = () => !!(env.AWS_BUCKET && env.AWS_ENDPOINT && env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY && env.AWS_URL)

let made: S3Client | undefined
const s3 = () =>
  (made ??= new S3Client({
    region: env.AWS_REGION,
    endpoint: env.AWS_ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId: env.AWS_ACCESS_KEY_ID!, secretAccessKey: env.AWS_SECRET_ACCESS_KEY! },
  }))

const base = () => env.AWS_URL!.replace(/\/+$/, '')

export const bucket = {
  presign() {
    const key = `rsc-tmp/${crypto.randomUUID()}`
    const url = Bun.s3.presign(key, {
      method: 'PUT',
      expiresIn: 600,
      bucket: env.AWS_BUCKET,
      endpoint: env.AWS_ENDPOINT,
      region: env.AWS_REGION,
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    })
    return { key, url }
  },

  async claim(key, { field, accept = IMAGES, maxSize = LARGEST }) {
    const refused = () => new ActionValidationError({ [field]: ['Choose another file: a PNG, JPEG, WebP, GIF or AVIF up to 20 MB.'] })
    const kept = `uploads/${crypto.randomUUID()}`
    try {
      // The first bytes, the size and the ETag in one answer: they are of the
      // same file, and the copy below is of that file or of nothing.
      const sent = await s3().send(new GetObjectCommand({ Bucket: env.AWS_BUCKET, Key: key, Range: 'bytes=0-63' }))
      const start = new Blob([await sent.Body!.transformToByteArray() as Uint8Array<ArrayBuffer>])
      const size = Number(sent.ContentRange?.split('/')[1])
      if (!(size <= maxSize) || !(await acceptsStored(accept, start))) throw refused()
      await s3().send(
        new CopyObjectCommand({
          Bucket: env.AWS_BUCKET,
          Key: kept,
          CopySource: `${env.AWS_BUCKET}/${key}`,
          CopySourceIfMatch: sent.ETag,
          MetadataDirective: 'REPLACE',
          ContentType: (await sniff(start)) ?? 'application/octet-stream',
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      )
    } catch (error) {
      // Never sent, replaced since it was checked, or empty.
      if (error instanceof S3ServiceException && [404, 412, 416].includes(error.$metadata.httpStatusCode ?? 0)) throw refused()
      throw error
    }
    return `${base()}/${kept}`
  },

  async remove(url) {
    if (!url.startsWith(`${base()}/uploads/`)) return
    await s3().send(new DeleteObjectCommand({ Bucket: env.AWS_BUCKET, Key: url.slice(base().length + 1) }))
  },
} satisfies Storage
