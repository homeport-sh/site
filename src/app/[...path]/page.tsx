import type { Config } from '@puckeditor/core'
import { Render } from '@puckeditor/core/rsc'
import type { Metadata } from '@rsc-kit/core/metadata'
import { notFound } from '@rsc-kit/core/not-found'
import { blocks, Drawn } from '@/blocks'
import { PageStyles, SiteFrame, SiteStyles } from '@/site/look'
import { pageMetadata } from '@/site/metadata'
import { pageAt } from '@/site/pages'
import { siteSettings } from '@/site/settings'

// Every page an editor makes, home included. Rendered on its first visit and
// kept (by homeport's edge), so a visit doesn't wake the app; a save says
// which address changed and the next visit gets it.
export const revalidate = 3600
// Never at build: the pages are in the app's database, and one template build
// serves every app made from it.
export const prerender = false

type Props = { params: Promise<{ path: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const path = (await params).path ?? ''
  const [page, look] = await Promise.all([pageAt(path), siteSettings()])
  return page ? pageMetadata(page, look) : {}
}

// Puck's own server Render over blocks that are server components: the page
// sends no JavaScript for what is drawn here.
const config: Config = {
  components: Object.fromEntries(
    Object.keys(blocks).map((type) => [type, { render: (props: Record<string, unknown>) => <Drawn type={type} props={props} /> }]),
  ),
}

export default async function SitePage({ params }: Props) {
  const path = (await params).path ?? ''
  const [page, look] = await Promise.all([pageAt(path), siteSettings()])
  if (!page) notFound()
  return (
    <SiteFrame look={look}>
      <SiteStyles look={look} />
      <PageStyles css={page.css} />
      <Render config={config} data={{ root: {}, content: page.content }} />
    </SiteFrame>
  )
}
