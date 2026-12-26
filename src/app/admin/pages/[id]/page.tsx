import { Suspense } from 'react'
import { notFound } from '@rsc-kit/core/not-found'
import { currentUser } from '@/auth'
import { Drawn, specs } from '@/blocks'
import { drawingKey, toEdit } from '@/blocks/spec'
import { Editor } from '@/editor/editor'
import { pageById } from '@/site/pages'
import { siteCss, siteSettings } from '@/site/settings'
import { hasBucket } from '@/site/storage'
import { draftOf, waitingFor } from '@/site/waiting'

type Props = { params: Promise<{ id: string }> }

/**
 * The visual editor. Everything on the canvas is drawn here, by the same
 * server components the site uses: each block on the page, and one of each
 * kind as it looks when first dropped, so both show without asking again.
 */
export default function EditPage({ params }: Props) {
  return (
    <div className="fixed inset-0 z-50 bg-background">
      <Suspense fallback={<p className="grid h-full place-items-center text-muted-foreground">Opening the editor…</p>}>
        <Loaded params={params} />
      </Suspense>
    </div>
  )
}

async function Loaded({ params }: Props) {
  const page = await pageById((await params).id)
  if (!page) notFound()
  // after the page: a save in between is then refused, not written over
  const [held, look, user] = await Promise.all([waitingFor(page.id), siteSettings(), currentUser()])
  // what waits is what is worked on; visitors still see the page
  const draft = { ...draftOf(page), ...held?.draft }

  const kinds = specs()
  const content = toEdit(kinds, draft.content)
  const drawn = [...content, ...Object.entries(kinds).map(([type, { start }]) => ({ type, props: start }))]
    .filter(({ type }) => Object.hasOwn(kinds, type))
    .map(({ type, props }) => ({ key: drawingKey(type, kinds[type], props), ui: <Drawn type={type} props={props} /> }))

  const { publishAt, unpublishAt, ...rest } = draft
  const iso = (at: Date | null) => (at ? at.toISOString() : '')
  const preview = { css: siteCss(look), scheme: look.scheme, logo: look.logo }
  return (
    <Editor
      page={{ ...rest, content, id: page.id, version: page.version, publishAt: iso(publishAt), unpublishAt: iso(unpublishAt) }}
      live={{ slug: page.slug, published: page.published }}
      waiting={!!held}
      kinds={kinds}
      drawn={drawn}
      uploads={hasBucket()}
      preview={preview}
      owner={!!user?.roles.includes('owner')}
    />
  )
}
