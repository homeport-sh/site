import type { ReactNode } from 'react'
import { env } from '@/env'
import { followable } from './links'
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

/**
 * A page's frame: light or dark as the settings say, the logo and menu above
 * the blocks, the footer below them. No JavaScript: the menu wraps on a phone.
 */
export async function SiteFrame({ look, children }: { look: Look; children: ReactNode }) {
  const [menu, footerLinks] = await Promise.all([followable(look.menu), followable(look.footerLinks)])
  const footer = look.footerText !== '' || footerLinks.length > 0
  const name = look.name || env.SITE_TITLE
  return (
    <main className={`site min-h-dvh ${footer ? 'pb-10' : 'pb-20'}`} data-scheme={look.scheme}>
      {(look.logo || menu.length > 0) && (
        <header className={`site-header mx-auto flex w-full max-w-3xl px-5 pt-8${menu.length > 0 ? ' flex-wrap items-center justify-between gap-x-8 gap-y-4' : ''}`}>
          {look.logo ? (
            <a href="/" className="site-logo-link">
              <img src={look.logo} alt={look.name || 'Home'} className="site-logo h-9 w-auto" />
            </a>
          ) : (
            <a href="/" className="site-name font-display text-2xl">
              {name}
            </a>
          )}
          {menu.length > 0 && <Links name="Menu" links={menu} className="site-menu text-sm font-medium" />}
        </header>
      )}
      {children}
      {footer && (
        // at the bottom of the window when the page is shorter than it
        <footer className="site-footer sticky top-[100dvh] mx-auto w-full max-w-3xl px-5 pt-16 text-sm text-muted-foreground">
          <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4 border-t pt-6">
            {look.footerText && <p className="whitespace-pre-line text-pretty">{look.footerText}</p>}
            {footerLinks.length > 0 && <Links name="Footer" links={footerLinks} className="site-footer-links" />}
          </div>
        </footer>
      )}
    </main>
  )
}

function Links({ name, links, className }: { name: string; links: { label: string; at: string }[]; className: string }) {
  return (
    <nav aria-label={name} className={`${className} flex flex-wrap gap-x-6 gap-y-2`}>
      {links.map(({ label, at }, i) => (
        <a key={i} href={at} className="underline-offset-4 hover:underline">
          {label}
        </a>
      ))}
    </nav>
  )
}
