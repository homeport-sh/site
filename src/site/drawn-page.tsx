import type { Config } from '@puckeditor/core'
import { Render } from '@puckeditor/core/rsc'
import type { ReactNode } from 'react'
import { blocks, Drawn } from '@/blocks'
import type { Page } from '@/db/schema'
import { PageStyles, SiteFrame } from './look'
import type { Look } from './settings'

// Puck's own server Render over blocks that are server components: the page
// sends no JavaScript for what is drawn here.
const config: Config = {
  components: Object.fromEntries(
    Object.keys(blocks).map((type) => [type, { render: (props: Record<string, unknown>) => <Drawn type={type} props={props} /> }]),
  ),
}

/** A page as visitors get it: the site's styles, then its own, around its blocks. */
export function DrawnPage({ page, look, styles }: { page: Pick<Page, 'css' | 'content'>; look: Look; styles: ReactNode }) {
  return (
    <SiteFrame look={look}>
      {styles}
      <PageStyles css={page.css} />
      <Render config={config} data={{ root: {}, content: page.content }} />
    </SiteFrame>
  )
}
