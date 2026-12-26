import type { ReactNode } from 'react'
import { PickPage } from '@/admin/page-actions'
import { Previewed } from '@/admin/previewed'
import { pageById, pagesToLink } from '@/site/pages'
import type { Look } from '@/site/settings'

/** A page of the site in a look that is not the site's: the front page, or the one picked. */
export async function LookPreview({ look, picked, bar }: { look: Look; picked: string | null; bar: ReactNode }) {
  const pages = await pagesToLink()
  const at = pages.find(({ id }) => id === picked) ?? pages.find((page) => page.at === '/') ?? pages[0]
  const page = at && (await pageById(at.id))
  return (
    <Previewed
      page={page ?? { css: '', content: [] }}
      look={look}
      bar={
        <>
          {bar}
          {at && pages.length > 1 && <PickPage pages={pages.map(({ id, title }) => ({ id, title }))} at={at.id} />}
        </>
      }
    />
  )
}
