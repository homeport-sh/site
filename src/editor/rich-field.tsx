'use client'

import { RichTextMenu, type Field } from '@puckeditor/core'
import type { Editor } from '@tiptap/core'
import { Image } from '@tiptap/extension-image'
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table'
import { Plugin } from '@tiptap/pm/state'
import { ImageIcon, LinkIcon, TableIcon } from 'lucide-react'
import { useState, useSyncExternalStore, type ReactNode } from 'react'
import { ImageField } from './image-field'
import { upload } from './upload'

// Puck's own editor for text with formatting, with the parts it leaves out:
// links, pictures and tables. What it writes is HTML, and what is kept of
// that is the server's to say (blocks/rich-text.tsx).

/** What became of a pasted or dropped picture, for the menu to show. */
function uploading() {
  let said: { text: string; bad?: boolean } | null = null
  const watching = new Set<() => void>()
  return {
    now: () => said,
    say: (next: typeof said) => {
      said = next
      for (const tell of watching) tell()
    },
    watch: (tell: () => void) => {
      watching.add(tell)
      return () => void watching.delete(tell)
    },
  }
}
type Uploading = ReturnType<typeof uploading>

/** Pictures between paragraphs. One pasted or dropped as a file is sent to the bucket: only its address is ever in the text. */
const pictures = (uploads: boolean, status: Uploading) =>
  Image.extend({
    // an address the page would show: never the picture's own data, nor a file on someone's disk
    parseHTML: () => [{ tag: 'img[src^="https://"]' }, { tag: 'img[src^="/"]' }],
    // Not Tiptap's own file handler: it treats every paste that has HTML the
    // same way, so either Word's text is lost or a picture copied from a web
    // page stays on that site.
    addProseMirrorPlugins() {
      const { editor } = this
      const take = (data: DataTransfer | null, at?: number) => {
        const files = [...(data?.files ?? [])].filter(({ type }) => type.startsWith('image/'))
        // Word and Excel send a picture of the words along with the words
        if (files.length === 0 || data?.getData('text/plain').trim()) return false
        void send(editor, files, uploads, status, at)
        return true
      }
      return [
        new Plugin({
          props: {
            handlePaste: (_view, event) => take(event.clipboardData),
            // a picture dragged from one place in the text to another is the editor's to move
            handleDrop: (view, event) => !view.dragging && take(event.dataTransfer, view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos),
          },
        }),
      ]
    },
  })

async function send(editor: Editor, files: File[], uploads: boolean, status: Uploading, at?: number) {
  if (!uploads) {
    status.say({ text: "Pictures need public storage: add it on this app's Storage tab in homeport.", bad: true })
    return
  }
  if (at !== undefined) editor.commands.setTextSelection(at)
  for (const file of files) {
    status.say({ text: 'Uploading…' })
    const sent = await upload(file)
    if (editor.isDestroyed) break
    if ('problem' in sent) {
      status.say({ text: sent.problem, bad: true })
      return
    }
    // whoever went on to write elsewhere meanwhile is left where they are
    const writingIn = document.activeElement
    insert(editor, sent.url, '')
    if (writingIn instanceof HTMLElement && writingIn !== document.body) writingIn.focus()
  }
  status.say(null)
}

/** Puck passes on only what is written while the editor has the focus. */
function writing(editor: Editor) {
  editor.view.focus()
  return editor.chain()
}

function insert(editor: Editor, src: string, alt: string) {
  // past a selected picture, not over it
  const { to } = editor.state.selection
  writing(editor).insertContentAt(to, { type: 'image', attrs: { src, alt } }).run()
}

const box = 'rounded-md border border-input bg-transparent px-3 py-1.5'
const button = 'rounded-md border px-2.5 py-1 disabled:opacity-50'

function LinkPanel({ editor, close }: { editor: Editor; close: () => void }) {
  const had = (editor.getAttributes('link').href as string | undefined) ?? ''
  const [to, setTo] = useState(had)
  const nothing = editor.state.selection.empty && !had
  function put() {
    const link = to.trim()
    if (!link) return
    const chain = writing(editor)
    // nothing chosen to turn into a link: the address is its own words
    if (nothing) chain.insertContent({ type: 'text', text: link, marks: [{ type: 'link', attrs: { href: link } }] }).run()
    else chain.extendMarkRange('link').setLink({ href: link }).run()
    close()
  }
  return (
    <>
      <label className="grid gap-1.5">
        <span className="font-medium">Link to</span>
        <input
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          value={to}
          placeholder="https://… or /contact"
          onChange={(event) => setTo(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            put()
          }}
          className={box}
        />
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={put} disabled={!to.trim()} className={button}>{had ? 'Change' : 'Add link'}</button>
        {had && (
          <button type="button" onClick={() => { writing(editor).extendMarkRange('link').unsetLink().run(); close() }} className={button}>
            Remove link
          </button>
        )}
      </div>
    </>
  )
}

function PicturePanel({ editor, uploads, close }: { editor: Editor; uploads: boolean; close: () => void }) {
  const chosen = editor.isActive('image') ? (editor.getAttributes('image') as { src: string; alt: string | null }) : null
  const [src, setSrc] = useState(chosen?.src ?? '')
  const [alt, setAlt] = useState(chosen?.alt ?? '')
  function put() {
    if (chosen) writing(editor).updateAttributes('image', { src, alt }).run()
    else insert(editor, src, alt)
    close()
  }
  return (
    <>
      <ImageField label="Picture" value={src} onChange={setSrc} uploads={uploads} />
      <input aria-label="Describe it" placeholder="Describe it, for people who cannot see it" value={alt} maxLength={300} onChange={(event) => setAlt(event.target.value)} className={box} />
      <button type="button" onClick={put} disabled={!/^(https:\/\/|\/)/.test(src)} className={`${button} justify-self-start`}>
        {chosen ? 'Change' : 'Add picture'}
      </button>
    </>
  )
}

function TablePanel({ editor }: { editor: Editor }) {
  const doing: [string, () => void][] = [
    ['Row below', () => writing(editor).addRowAfter().run()],
    ['Column after', () => writing(editor).addColumnAfter().run()],
    ['Delete row', () => writing(editor).deleteRow().run()],
    ['Delete column', () => writing(editor).deleteColumn().run()],
    ['Heading row', () => writing(editor).toggleHeaderRow().run()],
    ['Delete table', () => writing(editor).deleteTable().run()],
  ]
  return (
    <div className="flex flex-wrap gap-2">
      {doing.map(([label, run]) => (
        <button key={label} type="button" onClick={run} className={button}>{label}</button>
      ))}
    </div>
  )
}

function Menu({ editor, where, readOnly, uploads, status }: { editor: Editor | null; where: Record<string, boolean | undefined> | null; readOnly: boolean; uploads: boolean; status: Uploading }) {
  const [open, setOpen] = useState<'link' | 'picture' | null>(null)
  const said = useSyncExternalStore(status.watch, status.now, status.now)
  const { inLink = false, onPicture = false, inTable = false } = where ?? {}
  const off = readOnly || !editor
  const toggle = (panel: 'link' | 'picture') => setOpen(open === panel ? null : panel)
  const close = () => setOpen(null)
  return (
    // data-puck-rte-menu: typing in here is still editing this text
    <div data-puck-rte-menu className="rich-menu bg-background">
      <RichTextMenu>
        <RichTextMenu.Group>
          <RichTextMenu.HeadingSelect />
          <RichTextMenu.ListSelect />
        </RichTextMenu.Group>
        <RichTextMenu.Group>
          <RichTextMenu.Bold />
          <RichTextMenu.Italic />
          <RichTextMenu.Underline />
          <RichTextMenu.Strikethrough />
        </RichTextMenu.Group>
        <RichTextMenu.Group>
          <RichTextMenu.Control title="Link" icon={<LinkIcon />} disabled={off} active={open === 'link' || inLink} onClick={() => toggle('link')} />
          <RichTextMenu.Control title="Picture" icon={<ImageIcon />} disabled={off} active={open === 'picture' || onPicture} onClick={() => toggle('picture')} />
          <RichTextMenu.Control
            title="Table"
            icon={<TableIcon />}
            disabled={off || inTable}
            active={inTable}
            onClick={() => editor && writing(editor).insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run()}
          />
        </RichTextMenu.Group>
        <RichTextMenu.Group>
          <RichTextMenu.Blockquote />
          <RichTextMenu.InlineCode />
          <RichTextMenu.CodeBlock />
          <RichTextMenu.HorizontalRule />
        </RichTextMenu.Group>
      </RichTextMenu>
      {editor && !readOnly && (open || inTable) && (
        <div className="grid gap-2 border-t p-3 text-sm">
          {open === 'link' && <LinkPanel editor={editor} close={close} />}
          {open === 'picture' && <PicturePanel editor={editor} uploads={uploads} close={close} />}
          {inTable && !open && <TablePanel editor={editor} />}
        </div>
      )}
      {said && <p role={said.bad ? 'alert' : 'status'} className={`border-t p-3 text-sm ${said.bad ? 'text-destructive' : 'text-muted-foreground'}`}>{said.text}</p>}
    </div>
  )
}

/** Where the cursor is: the menu is drawn again when one of these changes. */
const at = ({ editor }: { editor: Editor | null }) => ({
  inLink: !!editor?.isActive('link'),
  onPicture: !!editor?.isActive('image'),
  inTable: !!editor?.isActive('table'),
})

/** The side panel's control for text with formatting. */
export function richField(label: string, uploads: boolean): Field {
  const status = uploading()
  return {
    type: 'richtext',
    label,
    // written in the side panel alone: the canvas is the server's drawing
    contentEditable: false,
    initialHeight: 420,
    options: { heading: { levels: [2, 3, 4] }, textAlign: false, link: { openOnClick: false } },
    tiptap: {
      selector: at,
      extensions: [pictures(uploads, status), Table.configure({ resizable: false }), TableRow, TableHeader, TableCell],
    },
    renderMenu: ({ editor, editorState, readOnly }): ReactNode => <Menu editor={editor} where={editorState} readOnly={readOnly} uploads={uploads} status={status} />,
  }
}
