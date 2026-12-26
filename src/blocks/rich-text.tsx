import { Fragment, type ReactNode } from 'react'
import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5'
import * as z from 'zod'
import { asHtml, escaped } from '@/lib/as-html'
import { href, imageSrc } from '@/lib/href'

// Text with formatting. What arrives is HTML anyone may have written - typed
// in the editor, pasted, sent by a program - so none of it is ever passed on:
// it is read into the few parts below, and those are written out again, as
// HTML to keep and as React elements to show. What isn't one of them has
// nowhere to go: no script, no style, no attribute nobody named here.

type Mark = 'strong' | 'em' | 'u' | 's' | 'code'
/** Some words, or a line break, with the formatting they have. */
interface Words {
  text: string
  marks: Mark[]
  link: string | null
}
type Line = 'p' | 'h2' | 'h3' | 'h4'
interface Cell {
  head: boolean
  across: number
  down: number
  parts: Part[]
}
type Part =
  | { is: Line; words: Words[] }
  | { is: 'ul'; items: Part[][] }
  | { is: 'ol'; start: number; items: Part[][] }
  | { is: 'blockquote'; parts: Part[] }
  | { is: 'pre'; text: string }
  | { is: 'hr' }
  | { is: 'img'; src: string; alt: string }
  | { is: 'table'; rows: Cell[][] }

type Node = DefaultTreeAdapterTypes.ChildNode
type Element = DefaultTreeAdapterTypes.Element

const tags = (names: string) => new Set(names.split(' '))
/** Dropped with everything in them: their text is not writing. */
const GONE = tags('script style svg math iframe object embed noscript template title head select textarea audio video canvas')
/** What ends the paragraph before it. Any tag in neither list is as if only its text were there. */
const BLOCKS = tags(
  'address article aside blockquote body caption center dd details dialog dir div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr img li main menu nav ol p pre search section summary table ul',
)
const MARKS: Record<string, Mark> = { strong: 'strong', b: 'strong', em: 'em', i: 'em', u: 'u', ins: 'u', s: 's', del: 's', strike: 's', code: 'code', kbd: 'code' }
/** The order formatting is nested in, so the same words are always the same HTML. */
const ORDER: Mark[] = ['strong', 'em', 'u', 's', 'code']
// The page has its one h1 already.
const LINES: Record<string, Line> = { p: 'p', h1: 'h2', h2: 'h2', h3: 'h3', h4: 'h4', h5: 'h4', h6: 'h4' }
/** Deeper than anyone writes: from here on, only the words. */
const DEEPEST = 24

const isElement = (node: Node): node is Element => 'tagName' in node
const attribute = (node: Element, name: string) => node.attrs.find((it) => it.name === name)?.value
const whole = (typed: string | undefined, most: number) => {
  const n = Number.parseInt(typed ?? '', 10)
  return n >= 1 && n <= most ? n : 1
}

/** The words in there, lines and all. Walks without recursing: it is what's used for the deepest. */
function textOf(nodes: Node[]): string {
  let text = ''
  const left = [...nodes].reverse()
  for (let node = left.pop(); node; node = left.pop()) {
    if (node.nodeName === '#text') text += (node as DefaultTreeAdapterTypes.TextNode).value
    else if (node.nodeName === 'br') text += '\n'
    else if (isElement(node) && !GONE.has(node.tagName)) left.push(...[...node.childNodes].reverse())
  }
  return text.replaceAll('\r', '')
}

/** Every element with a block somewhere inside. */
function around(root: Node[]): Set<unknown> {
  const holds = new Set<unknown>()
  const left = [...root]
  for (let node = left.pop(); node; node = left.pop()) {
    if (!isElement(node)) continue
    if (BLOCKS.has(node.tagName)) for (let up = node.parentNode; up && !holds.has(up); up = 'parentNode' in up ? up.parentNode : null) holds.add(up)
    left.push(...node.childNodes)
  }
  return holds
}

/** A paragraph's words as a browser shows them: spaces run together, none at either end, neighbours alike joined. */
function tidy(run: Words[]): Words[] {
  const kept: Words[] = []
  let open = false // whether a space here would show
  for (const { text, marks, link } of run) {
    const shown: string = text === '\n' ? text : text.replace(/[ \t\n\f]+/g, ' ').slice(!open && /^[ \t\n\f]/.test(text) ? 1 : 0)
    if (!shown) continue
    open = !/[ \n]$/.test(shown)
    const last = kept.at(-1)
    if (last && last.text !== '\n' && shown !== '\n' && last.link === link && last.marks.join() === marks.join()) last.text += shown
    else kept.push({ text: shown, marks, link })
  }
  while (kept.length && !kept[0].text.trim()) kept.shift()
  while (kept.length) {
    const last = kept.at(-1)!
    last.text = last.text.trimEnd()
    if (last.text) break
    kept.pop()
  }
  if (kept.length) kept[0].text = kept[0].text.trimStart()
  return kept
}

/** The parts some HTML is made of, or null: it holds a picture itself, not a picture's address. */
function read(html: string): Part[] | null {
  // no scripting: what's in a <noscript> is then read as the tags it is
  const root = parseFragment(html, { scriptingEnabled: false }).childNodes
  const holds = around(root)
  let picture = false

  function inline(node: Node, run: Words[], marks: Mark[], link: string | null, depth: number) {
    if (node.nodeName === '#text') run.push({ text: textOf([node]), marks, link })
    if (!isElement(node) || GONE.has(node.tagName)) return
    if (node.tagName === 'br') {
      run.push({ text: '\n', marks: [], link: null })
      return
    }
    const mark = Object.hasOwn(MARKS, node.tagName) ? MARKS[node.tagName] : undefined
    const now = mark && !marks.includes(mark) ? ORDER.filter((it) => it === mark || marks.includes(it)) : marks
    const to = node.tagName === 'a' ? href(attribute(node, 'href') ?? '') : link
    if (depth > DEEPEST) run.push({ text: textOf(node.childNodes).replaceAll('\n', ' '), marks: now, link: to })
    else for (const child of node.childNodes) inline(child, run, now, to, depth + 1)
  }

  /** What's in there, its loose words as lines of this kind. */
  function parts(nodes: Node[], line: Line, depth: number): Part[] {
    const found: Part[] = []
    let run: Words[] = []
    const end = () => {
      const words = tidy(run)
      if (words.length) found.push({ is: line, words })
      run = []
    }
    for (const node of nodes) {
      if (isElement(node) && !GONE.has(node.tagName) && (BLOCKS.has(node.tagName) || holds.has(node))) {
        end()
        found.push(...part(node, line, depth + 1))
      } else inline(node, run, [], null, 0)
    }
    end()
    return found
  }

  function part(node: Element, line: Line, depth: number): Part[] {
    const inside = node.childNodes
    if (depth > DEEPEST) {
      const words = tidy([{ text: textOf(inside).replaceAll('\n', ' '), marks: [], link: null }])
      return words.length ? [{ is: line, words }] : []
    }
    switch (node.tagName) {
      case 'ul':
      case 'ol': {
        const items = list(inside, depth)
        if (items.length === 0) return []
        return [node.tagName === 'ul' ? { is: 'ul', items } : { is: 'ol', start: whole(attribute(node, 'start'), 1_000_000), items }]
      }
      case 'blockquote': {
        const quoted = parts(inside, 'p', depth)
        return quoted.length ? [{ is: 'blockquote', parts: quoted }] : []
      }
      case 'pre': {
        const text = textOf(inside).replace(/\n+$/, '')
        return text.trim() ? [{ is: 'pre', text }] : []
      }
      case 'hr':
        return [{ is: 'hr' }]
      case 'img': {
        const typed = attribute(node, 'src') ?? ''
        if (/^\s*data:/i.test(typed)) picture = true
        const src = imageSrc(typed)
        return src ? [{ is: 'img', src, alt: (attribute(node, 'alt') ?? '').replaceAll('\r', '').trim().slice(0, 300).trim() }] : []
      }
      case 'table':
        return table(node, depth)
      default:
        return parts(inside, LINES[node.tagName] ?? line, depth)
    }
  }

  function list(nodes: Node[], depth: number): Part[][] {
    const items: Part[][] = []
    let loose: Node[] = []
    const end = () => {
      const found = parts(loose, 'p', depth)
      if (found.length) items.push(found)
      loose = []
    }
    for (const node of nodes) {
      if (node.nodeName === 'li') {
        end()
        loose = (node as Element).childNodes
        end()
      } else if (node.nodeName === 'ul' || node.nodeName === 'ol') {
        // a list straight in a list belongs to the line above it
        end()
        const nested = part(node as Element, 'p', depth + 1)
        const above = items.at(-1)
        if (above) above.push(...nested)
        else if (nested.length) items.push(nested)
      } else loose.push(node)
    }
    end()
    return items
  }

  function table(node: Element, depth: number): Part[] {
    const above: Part[] = []
    const rows: Cell[][] = []
    const row = (tr: Element) => {
      const cells = tr.childNodes.filter((it): it is Element => it.nodeName === 'td' || it.nodeName === 'th')
      if (cells.length === 0) return
      rows.push(
        cells.map((cell) => ({
          head: cell.tagName === 'th',
          across: whole(attribute(cell, 'colspan'), 50),
          down: whole(attribute(cell, 'rowspan'), 50),
          parts: parts(cell.childNodes, 'p', depth),
        })),
      )
    }
    for (const child of node.childNodes) {
      if (!isElement(child)) continue
      if (child.tagName === 'caption') above.push(...parts(child.childNodes, 'p', depth))
      for (const tr of child.childNodes) if (tr.nodeName === 'tr') row(tr as Element)
    }
    return rows.length ? [...above, { is: 'table', rows }] : above
  }

  const found = parts(root, 'p', 0)
  return picture ? null : found
}

/** Neighbouring words in the same link, together. */
function linked(words: Words[]): { link: string | null; words: Words[] }[] {
  const runs: { link: string | null; words: Words[] }[] = []
  for (const word of words) {
    const last = runs.at(-1)
    if (last && last.link === word.link) last.words.push(word)
    else runs.push({ link: word.link, words: [word] })
  }
  return runs
}

const written = (parts: Part[]): string => parts.map(html).join('')
function html(part: Part): string {
  switch (part.is) {
    case 'ul':
    case 'ol': {
      const start = part.is === 'ol' && part.start !== 1 ? ` start="${part.start}"` : ''
      return `<${part.is}${start}>${part.items.map((item) => `<li>${written(item)}</li>`).join('')}</${part.is}>`
    }
    case 'blockquote':
      return `<blockquote>${written(part.parts)}</blockquote>`
    case 'pre':
      return `<pre><code>${escaped(part.text)}</code></pre>`
    case 'hr':
      return '<hr>'
    case 'img':
      return `<img src="${escaped(part.src)}" alt="${escaped(part.alt)}">`
    case 'table': {
      const cell = ({ head, across, down, parts }: Cell) => {
        const tag = head ? 'th' : 'td'
        return `<${tag}${across > 1 ? ` colspan="${across}"` : ''}${down > 1 ? ` rowspan="${down}"` : ''}>${written(parts) || '<p></p>'}</${tag}>`
      }
      return `<table><tbody>${part.rows.map((row) => `<tr>${row.map(cell).join('')}</tr>`).join('')}</tbody></table>`
    }
    default: {
      const marked = ({ text, marks }: Words) => marks.reduceRight((inside, mark) => `<${mark}>${inside}</${mark}>`, text === '\n' ? '<br>' : escaped(text))
      const words = linked(part.words).map(({ link, words }) => {
        const inside = words.map(marked).join('')
        return link === null ? inside : `<a href="${escaped(link)}">${inside}</a>`
      })
      return `<${part.is}>${words.join('')}</${part.is}>`
    }
  }
}

const LOOK: Record<Line, string> = {
  p: 'mt-4 leading-relaxed text-pretty',
  h2: 'mt-10 font-display text-2xl text-balance text-foreground',
  h3: 'mt-8 font-display text-xl text-balance text-foreground',
  h4: 'mt-6 font-medium text-foreground',
}
const drawn = (parts: Part[]): ReactNode => parts.map((part, i) => <Fragment key={i}>{draw(part)}</Fragment>)
function draw(part: Part): ReactNode {
  switch (part.is) {
    case 'ul':
    case 'ol': {
      const items = part.items.map((item, i) => (
        <li key={i} className="pl-1 *:first:mt-0 [&>:not(:first-child)]:mt-2">
          {drawn(item)}
        </li>
      ))
      return part.is === 'ul' ? (
        <ul className="mt-4 grid list-disc gap-2 pl-6">{items}</ul>
      ) : (
        <ol start={part.start} className="mt-4 grid list-decimal gap-2 pl-6">{items}</ol>
      )
    }
    case 'blockquote':
      return <blockquote className="mt-6 border-l-2 border-primary pl-5 *:first:mt-0">{drawn(part.parts)}</blockquote>
    case 'pre':
      return (
        <pre className="mt-6 overflow-x-auto rounded-lg bg-muted p-4 text-sm text-foreground">
          <code>{part.text}</code>
        </pre>
      )
    case 'hr':
      return <hr className="my-8" />
    case 'img':
      return <img src={part.src} alt={part.alt} loading="lazy" className="mt-6 h-auto max-w-full rounded-lg" />
    case 'table':
      return (
        <div className="mt-6 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <tbody>
              {part.rows.map((row, i) => (
                <tr key={i} className="border-b">
                  {row.map(({ head, across, down, parts }, j) => {
                    const Tag = head ? 'th' : 'td'
                    return (
                      <Tag key={j} colSpan={across > 1 ? across : undefined} rowSpan={down > 1 ? down : undefined} className={`px-3 py-2 align-top *:first:mt-0 ${head ? 'font-medium text-foreground' : ''}`}>
                        {drawn(parts)}
                      </Tag>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    default: {
      const Tag = part.is
      return (
        <Tag className={LOOK[part.is]}>
          {linked(part.words).map(({ link, words }, i) => {
            const inside = words.map((word, j) => <Fragment key={j}>{marked(word)}</Fragment>)
            return link === null ? (
              <Fragment key={i}>{inside}</Fragment>
            ) : (
              <a key={i} href={link} className="text-foreground underline underline-offset-4">{inside}</a>
            )
          })}
        </Tag>
      )
    }
  }
}
function marked({ text, marks }: Words): ReactNode {
  return marks.reduceRight<ReactNode>(
    (inside, Mark) => <Mark className={Mark === 'strong' ? 'font-semibold text-foreground' : Mark === 'code' ? 'rounded bg-muted px-1 py-0.5 text-[0.9em]' : undefined}>{inside}</Mark>,
    text === '\n' ? <br /> : text,
  )
}

/** The most one block keeps: some fifteen thousand words. */
const LONGEST = 100_000

/** A block's field for it: whatever HTML arrives, what is kept is only the parts above. */
export const richText = z
  .string()
  .max(LONGEST * 10)
  .default('')
  .transform((typed, ctx) => {
    const parts = read(asHtml(typed))
    const kept = parts && written(parts)
    if (kept !== null && kept.length <= LONGEST) return kept
    ctx.addIssue({ code: 'custom', message: kept === null ? 'A picture is kept as its address.' : 'Too long.' })
    return z.NEVER
  })

/** The same, on the page: drawn by the server, nothing for the browser to run. */
export function RichText({ text }: { text: string }) {
  return <div className="text-muted-foreground">{drawn(read(asHtml(text)) ?? [])}</div>
}
