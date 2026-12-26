import type { ReactNode } from 'react'
import type { Draft } from '@/site/pages'
import { DrawnPage } from '@/site/drawn-page'
import { siteCss, siteSettings } from '@/site/settings'

/**
 * A page as it would be on the site, under a bar that says what it is. The
 * site's styles are in the page here, not in <head>, so they leave with it
 * and never reach the rest of the admin.
 */
export async function Previewed({ page, bar }: { page: Draft; bar: ReactNode }) {
  const look = await siteSettings()
  const css = siteCss(look)
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2 text-sm">{bar}</div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <DrawnPage page={page} look={look} styles={css ? <style>{css}</style> : null} />
      </div>
    </div>
  )
}
