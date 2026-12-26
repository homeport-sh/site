'use client'

import { useState, type ReactNode } from 'react'
import { Form } from '@rsc-kit/core/form'
import Link from '@rsc-kit/core/Link'
import { ImageField } from '@/editor/image-field'
import { saveSettings } from '@/server/settings'
import { FONTS, RADII, SCHEMES, type Look } from '@/site/look-options'
import { LinksField, type PageToLink } from './links-field'

const box = 'rounded-md border border-input bg-transparent px-3 py-1.5 text-sm'

function Setting({ label, help, error, children }: { label?: string; help?: string; error?: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 text-sm">
      {label && <span className="font-medium">{label}</span>}
      {children}
      {help && <p className="text-muted-foreground">{help}</p>}
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </div>
  )
}

function Choices({ name, options, start }: { name: string; options: Record<string, string>; start: string }) {
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-2">
      {Object.entries(options).map(([value, label]) => (
        <label key={value} className="flex items-center gap-2">
          <input type="radio" name={name} value={value} defaultChecked={start === value} />
          {label}
        </label>
      ))}
    </div>
  )
}

const labels = <T extends Record<string, { label: string }>>(o: T) => Object.fromEntries(Object.entries(o).map(([k, { label }]) => [k, label]))

/** The site's settings: anyone on the team saves them, the custom CSS only the owner. */
export function SettingsForm({ look, version, waiting, pages, owner, uploads }: { look: Look; version: number; waiting: boolean; pages: PageToLink[]; owner: boolean; uploads: boolean }) {
  // the version the next save starts from, whether what is shown waits, and
  // the version the fields were filled from
  const [now, setNow] = useState({ version, waiting, filled: version })
  // discarded, put live or brought back on another page: fill them again
  if (version > now.version) setNow({ version, waiting, filled: version })
  return (
    // Kept after a save, not reset: a reset puts back what the page loaded
    // with, so a save looked undone though the site had it.
    <Form
      action={saveSettings}
      key={now.filled}
      resetOnSuccess={false}
      onSuccess={({ data }) => data && setNow({ ...data, filled: now.filled })}
      defaultValues={{ logo: look.logo, favicon: look.favicon, shareImage: look.shareImage, accent: look.accent }}
      className="grid gap-8"
    >
      {({ pending, error, field, formError, recentlySucceeded }) => {
        const image = (name: 'logo' | 'favicon' | 'shareImage', label: string, help: string) => {
          const bound = field(name)
          return (
            <Setting help={help} error={error(name)}>
              <input type="hidden" name={name} value={bound.value ?? ''} />
              <ImageField label={label} value={bound.value ?? ''} onChange={(url) => bound.onChange(url)} uploads={uploads} />
            </Setting>
          )
        }
        const accent = field('accent')
        return (
          <>
            <section className="grid gap-5">
              <h2 className="text-lg font-medium">The site</h2>
              <Setting label="Site name" help="After each page's title in a browser tab and a shared link." error={error('name')}>
                <input name="name" defaultValue={look.name} maxLength={80} className={box} />
              </Setting>
              {image('logo', 'Logo', 'Shown at the top of every page.')}
              {image('favicon', 'Favicon', 'The small picture in a browser tab: a square PNG. Without one, the logo is used.')}
              {image('shareImage', 'Share image', 'The picture a shared link shows, 1200 × 630. A page can have its own, in the editor.')}
            </section>

            <section className="grid gap-5">
              <h2 className="text-lg font-medium">Menu and footer</h2>
              <Setting label="Menu" help="At the top of every page, beside the logo or the site's name. A page that isn't showing is left out." error={error('menu')}>
                <LinksField name="menu" start={look.menu} pages={pages} error={error} />
              </Setting>
              <Setting label="Footer text" help="At the bottom of every page: your company, its address, a phone number." error={error('footerText')}>
                <textarea name="footerText" defaultValue={look.footerText} maxLength={500} rows={3} className={box} />
              </Setting>
              <Setting label="Footer links" error={error('footerLinks')}>
                <LinksField name="footerLinks" start={look.footerLinks} pages={pages} error={error} />
              </Setting>
            </section>

            <section className="grid gap-5">
              <h2 className="text-lg font-medium">The look</h2>
              <Setting label="Accent colour" help="Buttons, links and highlights. Empty for the template's own." error={error('accent')}>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    aria-label="Pick the accent colour"
                    value={accent.value || '#c2410c'}
                    onChange={(event) => accent.onChange(event.target.value)}
                    className="h-9 w-12 cursor-pointer rounded border bg-transparent"
                  />
                  <input name="accent" value={accent.value ?? ''} onChange={(event) => accent.onChange(event.target.value)} placeholder="#0d9488" className={`${box} w-32 font-mono`} />
                  {accent.value && (
                    <button type="button" onClick={() => accent.onChange('')} className="text-sm underline underline-offset-4">
                      Use the template's
                    </button>
                  )}
                </div>
              </Setting>
              <Setting label="Font" error={error('font')}>
                <select name="font" defaultValue={look.font} className={box}>
                  {Object.entries(FONTS).map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </Setting>
              <Setting label="Corners" error={error('radius')}>
                <Choices name="radius" options={labels(RADII)} start={look.radius} />
              </Setting>
              <Setting label="Light or dark" error={error('scheme')}>
                <Choices name="scheme" options={SCHEMES} start={look.scheme} />
              </Setting>
            </section>

            <section className="grid gap-5">
              <h2 className="text-lg font-medium">Custom CSS</h2>
              <Setting
                label="CSS for every page"
                help={
                  owner
                    ? 'After the theme, so it wins. Each block has a class to style it by: .site-hero, .site-text, .site-features, .site-prices, .site-questions, .site-quotes, .site-image, .site-signup, .site-button, .site-opening; .site-header holds the logo and .site-menu, .site-footer is below the blocks. A colour that should change with light or dark: light-dark(light one, dark one).'
                    : "Only the app's owner can change this."
                }
                error={error('css')}
              >
                <textarea name="css" defaultValue={look.css} readOnly={!owner} rows={12} spellCheck={false} className={`${box} font-mono read-only:opacity-60`} />
              </Setting>
            </section>

            <input type="hidden" name="version" value={now.version} />
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" name="how" value="live" disabled={pending} className="h-9 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60">
                Put live
              </button>
              <button type="submit" name="how" value="later" disabled={pending} className="h-9 rounded-md border px-4 text-sm font-medium disabled:opacity-60">
                Save for later
              </button>
              {now.waiting && (
                <Link href="/admin/settings/preview" className="text-sm underline underline-offset-4">
                  Preview
                </Link>
              )}
              <Link href="/admin/settings/history" className="text-sm underline underline-offset-4">
                History
              </Link>
              {pending ? (
                <span role="status" className="text-sm text-muted-foreground">Saving…</span>
              ) : now.waiting ? (
                <span role="status" className="text-sm text-muted-foreground">These changes are not on the site yet.</span>
              ) : (
                recentlySucceeded && <span role="status" className="text-sm text-muted-foreground">Saved, and on the site</span>
              )}
              {formError && <span role="alert" className="text-sm text-destructive">{formError}</span>}
            </div>
          </>
        )
      }}
    </Form>
  )
}
