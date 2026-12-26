// Text with formatting is kept as HTML. Text saved before a block had any is
// kept as it was typed, and read as the HTML it amounts to - by the server
// that draws it and by the editor that opens it, so both see the same.

/** Starts with a tag that writing is made of: "a < b" and "<3" are words. */
const WRITTEN = /^\s*<(?:p|h[1-6]|ul|ol|li|dl|blockquote|pre|hr|img|table|figure|div|section|article|span|a|b|strong|i|em|u|s|code|br)[\s/>]/i

export function asHtml(text: string): string {
  if (WRITTEN.test(text)) return text
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${escaped(paragraph).replace(/\r?\n/g, '<br>')}</p>`)
    .join('')
}

/** Words as they go between tags, or inside a quoted attribute. */
export const escaped = (words: string) => words.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
