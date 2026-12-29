const YOUTUBE = /^(?:https?:)?\/\/(?:(?:www\.|m\.)?youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#\s]*&(?:amp;)?)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{6,})/
const VIMEO = /^(?:https?:)?\/\/(?:(?:www\.)?vimeo\.com|player\.vimeo\.com\/video)\/(\d+)/

/** The page a video is watched on, for any of its addresses on YouTube or Vimeo; null for another address. */
export function videoPage(url: string): string | null {
  const youtube = url.match(YOUTUBE)?.[1]
  if (youtube) return `https://www.youtube.com/watch?v=${youtube}`
  const vimeo = url.match(VIMEO)?.[1]
  return vimeo ? `https://vimeo.com/${vimeo}` : null
}
