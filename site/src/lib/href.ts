const SAFE = /^(https?:\/\/|mailto:|tel:|#|\/(?![/\\]))/i

/** A link an editor typed, or null when a browser would run it or it names nowhere. */
export function href(typed: string): string | null {
  const link = typed.trim()
  if (SAFE.test(link)) return link
  // example.com/pricing, as people type it
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#].*)?$/i.test(link) ? `https://${link}` : null
}

/** An image's address: https, or a path on this site. */
export function imageSrc(typed: string): string | null {
  const src = typed.trim()
  return /^(https:\/\/|\/(?![/\\]))/i.test(src) ? src : null
}
