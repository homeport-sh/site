import type { ReactNode } from 'react'
import { safeCss, themeCss, type Look } from './settings'

/**
 * The settings on a page: the theme, then the owner's CSS, both put in
 * <head> by React after the app's stylesheet, so each wins over what is
 * before it. Nothing when the settings are the template's own.
 */
export function SiteStyles({ look }: { look: Look }) {
  const theme = themeCss(look)
  return (
    <>
      {theme && (
        <style href="site-theme" precedence="site">
          {theme}
        </style>
      )}
      {look.css && (
        <style href="site-css" precedence="site">
          {safeCss(look.css)}
        </style>
      )}
    </>
  )
}

/**
 * One page's own CSS. In the page, not in <head>: it comes after the site's,
 * so it wins, and it goes with the page instead of staying behind for the next.
 */
export function PageStyles({ css }: { css: string }) {
  return css ? <style>{safeCss(css)}</style> : null
}

/** A page's frame: light or dark as the settings say, and the logo above the blocks. */
export function SiteFrame({ look, children }: { look: Look; children: ReactNode }) {
  return (
    <main className="site min-h-dvh pb-20" data-scheme={look.scheme}>
      {look.logo && (
        <header className="site-header mx-auto flex w-full max-w-3xl px-5 pt-8">
          <a href="/" className="site-logo-link">
            <img src={look.logo} alt={look.name || 'Home'} className="site-logo h-9 w-auto" />
          </a>
        </header>
      )}
      {children}
    </main>
  )
}
