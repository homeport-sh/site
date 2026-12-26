import type { Metadata } from '@rsc-kit/core/metadata'
import { notFound } from '@rsc-kit/core/not-found'
import { DrawnPage } from '@/site/drawn-page'
import { SiteStyles } from '@/site/look'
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

export default async function SitePage({ params }: Props) {
  const path = (await params).path ?? ''
  const [page, look] = await Promise.all([pageAt(path), siteSettings()])
  if (!page) notFound()
  return <DrawnPage page={page} look={look} styles={<SiteStyles look={look} />} />
}
