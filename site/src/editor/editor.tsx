'use client'

import '@puckeditor/core/no-external.css'
import { Button, createUsePuck, Puck, type Config, type Data, type Field } from '@puckeditor/core'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import Link from '@rsc-kit/core/Link'
import type { BlockSpec, Content, FieldSpec } from '@/blocks/spec'
import { savePage } from '@/server/editor'
import { DrawingsContext, DrawnBlock } from './drawn-block'
import { ImageField } from './image-field'

// Puck itself - dragging, the side panels, undo - is the browser's. What is
// on the canvas is not: see drawn-block.tsx.

interface EditedPage {
  id: string
  version: number
  slug: string
  title: string
  description: string
  published: boolean
  content: Content
}
interface Props {
  page: EditedPage
  kinds: Record<string, BlockSpec>
  drawn: { key: string; ui: ReactNode }[]
  uploads: boolean
}
type Settings = { title: string; slug: string; description: string; published: boolean }

function fieldFor(spec: FieldSpec, uploads: boolean): Field {
  switch (spec.type) {
    case 'choice':
      return { type: 'radio', label: spec.label, options: spec.options }
    case 'list':
      return {
        type: 'array',
        label: spec.label,
        arrayFields: fieldsFor(spec.fields, uploads),
        defaultItemProps: spec.start,
        getItemSummary: (item: Record<string, string>) => item[spec.item] || spec.label,
      } as Field
    case 'image':
      return {
        type: 'custom',
        label: spec.label,
        render: ({ value, onChange }) => <ImageField label={spec.label} value={(value as string | undefined) ?? ''} onChange={onChange} uploads={uploads} />,
      }
    case 'date':
      return {
        type: 'custom',
        label: spec.label,
        render: ({ value, onChange }) => (
          <label className="grid gap-2 text-sm">
            <span className="font-medium">{spec.label}</span>
            <input
              type="date"
              value={(value as string | undefined) ?? ''}
              onChange={(event) => onChange(event.target.value)}
              className="rounded-md border border-input bg-transparent px-3 py-1.5"
            />
          </label>
        ),
      }
    default:
      return { type: spec.type, label: spec.label }
  }
}
const fieldsFor = (fields: Record<string, FieldSpec>, uploads: boolean) =>
  Object.fromEntries(Object.entries(fields).map(([name, spec]) => [name, fieldFor(spec, uploads)]))

function configOf(kinds: Record<string, BlockSpec>, uploads: boolean): Config {
  const groups = new Map<string, string[]>()
  for (const [type, { group }] of Object.entries(kinds)) groups.set(group, [...(groups.get(group) ?? []), type])
  return {
    categories: Object.fromEntries([...groups].map(([title, components]) => [title, { title, components }])),
    components: Object.fromEntries(
      Object.entries(kinds).map(([type, spec]) => [
        type,
        {
          label: spec.label,
          fields: fieldsFor(spec.fields, uploads),
          defaultProps: spec.start,
          render: (props) => <DrawnBlock type={type} spec={spec} props={props} />,
        },
      ]),
    ),
    root: {
      fields: {
        title: { type: 'text', label: 'Title' },
        slug: { type: 'text', label: 'Address (home is the front page)' },
        description: { type: 'textarea', label: 'Description, for search engines' },
        published: {
          type: 'radio',
          label: 'Who can see it',
          options: [
            { label: 'Everyone', value: true },
            { label: 'Only you', value: false },
          ],
        },
      },
      render: ({ children }: { children: ReactNode }) => <main className="min-h-dvh pb-20">{children}</main>,
    },
  } as Config
}

const usePage = createUsePuck()
/** What is compared to know whether there is anything to save. */
const written = ({ root, content }: Pick<Data, 'root' | 'content'>) => JSON.stringify([root.props, content])

interface Saving {
  said: { text: string; bad?: boolean } | null
  saving: boolean
  edited: boolean
  live: { slug: string; published: boolean }
  save: (data: Data) => void
}
const SavingContext = createContext<Saving | null>(null)

/** The top right corner: leave, look at the page, save it. */
function Actions() {
  const { said, saving, edited, live, save } = useContext(SavingContext)!
  const data = usePage((puck) => puck.appState.data)
  return (
    <>
      {said && <span role="status" className={`max-w-sm text-sm ${said.bad ? 'text-destructive' : 'text-muted-foreground'}`}>{said.text}</span>}
      <Link
        href="/admin/pages"
        className="rounded-md px-3 py-1.5 text-sm"
        onClick={(event) => {
          if (edited && !window.confirm('Leave without saving your changes?')) event.preventDefault()
        }}
      >
        Close
      </Link>
      {live.published && (
        <a href={live.slug === 'home' ? '/' : `/${live.slug}`} target="_blank" rel="noreferrer" className="rounded-md border px-3 py-1.5 text-sm">View</a>
      )}
      <Button onClick={() => save(data)} disabled={!edited || saving} loading={saving}>Save</Button>
    </>
  )
}
const overrides = { headerActions: Actions }

export function Editor({ page, kinds, drawn, uploads }: Props) {
  const [drawings] = useState(() => new Map(drawn.map(({ key, ui }) => [key, ui])))
  const [config] = useState(() => configOf(kinds, uploads))
  const [opened] = useState<Data>(() => ({
    root: { props: { title: page.title, slug: page.slug, description: page.description, published: page.published } },
    content: page.content,
  }))
  const [live, setLive] = useState({ version: page.version, slug: page.slug, published: page.published })
  const [kept, setKept] = useState(() => written(opened))
  const [now, setNow] = useState(kept)
  const [saving, setSaving] = useState(false)
  const [said, setSaid] = useState<Saving['said']>(null)
  const edited = now !== kept

  useEffect(() => {
    if (!edited) return
    const ask = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [edited])

  async function save(data: Data) {
    const { title, slug, description, published } = data.root.props as unknown as Settings
    setSaving(true)
    setSaid(null)
    try {
      const answer = await savePage({ id: page.id, version: live.version, title, slug, description, published, content: data.content as Content })
      const { saved, refused } = answer.data ?? {}
      if (saved) {
        setLive(saved)
        setKept(written(data))
        setSaid({ text: saved.published ? 'Saved and live' : 'Saved' })
      } else {
        const wrong = Object.values(answer.validationErrors ?? {}).flat()[0]
        setSaid({ text: refused ?? wrong ?? answer.serverError ?? 'Not saved. Try again.', bad: true })
      }
    } catch {
      setSaid({ text: 'Not saved. Check your connection and try again.', bad: true })
    }
    setSaving(false)
  }

  return (
    <DrawingsContext value={drawings}>
      <SavingContext value={{ said, saving, edited, live, save: (data) => void save(data) }}>
        <Puck
          config={config}
          data={opened}
          headerTitle={page.title}
          height="100dvh"
          overrides={overrides}
          onChange={(data) => {
            setNow(written(data))
            setSaid(null)
          }}
        />
      </SavingContext>
    </DrawingsContext>
  )
}
