// What the editor's browser code knows about a block: plain data. What draws
// one (index.tsx) is a server component and never leaves the server.
import { asHtml } from '@/lib/as-html'

/** One control in the editor's side panel. `rich` is text with formatting, kept as HTML (rich-text.tsx). */
export type FieldSpec =
  | { type: 'text' | 'textarea' | 'rich' | 'date' | 'image'; label: string }
  | { type: 'choice'; label: string; options: { label: string; value: string }[] }
  | { type: 'list'; label: string; item: string; fields: Record<string, FieldSpec>; start: Record<string, unknown> }

export interface BlockSpec {
  label: string
  group: string
  fields: Record<string, FieldSpec>
  /** What a block holds when it is first dropped on a page. */
  start: Record<string, unknown>
}

/** A block on a page, as Puck keeps it. */
export interface BlockOnPage {
  type: string
  props: { id: string } & Record<string, unknown>
}
export type Content = BlockOnPage[]

/**
 * What a block looks like depends on its kind and its data, not on which one
 * it is, so this names a drawing: the same block twice is drawn once. Keys in
 * the spec's order, since an edit can move them.
 */
export function drawingKey(type: string, spec: BlockSpec, props: Record<string, unknown>): string {
  // a field the block was saved without counts as its start, as the editor shows it
  return JSON.stringify([type, ...Object.keys(spec.fields).map((name) => props[name] ?? spec.start[name] ?? null)])
}

/** A page's blocks as the editor opens them: text from before it had formatting becomes the HTML the editor writes. */
export function toEdit(kinds: Record<string, BlockSpec>, content: Content): Content {
  return content.map((block) => {
    const fields = Object.hasOwn(kinds, block.type) ? kinds[block.type].fields : {}
    const props = { ...block.props }
    for (const [name, { type }] of Object.entries(fields)) {
      const text = props[name]
      if (type === 'rich' && typeof text === 'string') props[name] = asHtml(text)
    }
    return { ...block, props }
  })
}
