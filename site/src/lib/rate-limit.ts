// Counts in this process's memory, at most 10,000 visitors: enough to make
// guessing the admin password hopeless, with nothing to set up.
const counts = new Map<string, { count: number; resetAt: number }>()

/** An IPv6 connection is given a whole /64, so its addresses count together. */
export function rateKey(ip: string | null): string {
  if (!ip) return 'unknown'
  if (!ip.includes(':')) return ip
  const address = ip.split('%')[0].toLowerCase()
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(address)
  if (mapped) return mapped[1]
  const [head, tail] = address.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`
}

/** Seconds to wait, or null when this attempt is within `most` a window. */
export function attempt(key: string, most: number, windowMs = 60_000): number | null {
  const now = Date.now()
  let held = counts.get(key)
  if (!held || held.resetAt <= now) {
    counts.delete(key)
    // Full: forget the oldest, never refuse the new one, or a flood of
    // made-up addresses locks the owner out.
    if (counts.size >= 10_000) counts.delete(counts.keys().next().value!)
    held = { count: 0, resetAt: now + windowMs }
    counts.set(key, held)
  }
  held.count++
  return held.count <= most ? null : Math.max(1, Math.ceil((held.resetAt - now) / 1000))
}
