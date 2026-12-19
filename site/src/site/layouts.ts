import type { Content } from '@/blocks/spec'

/** What a new page can start as. Copied into the page: changing one here changes no page. */
export const layouts = {
  blank: {
    label: 'Blank',
    content: (title: string): Content => place([['hero', { eyebrow: '', heading: title, highlight: '', lead: '', align: 'left' }]]),
  },
  waitlist: {
    label: 'Waitlist',
    content: (title: string, tagline: string): Content =>
      place([
        ['hero', { eyebrow: 'Waitlist open', heading: title, highlight: '', lead: tagline, align: 'left' }],
        ['signup', { heading: '', note: 'One email when it opens. Nothing else.' }],
      ]),
  },
  'coming-soon': {
    label: 'Coming soon',
    content: (title: string, tagline: string): Content =>
      place([
        ['hero', { eyebrow: 'Coming soon', heading: title, highlight: '', lead: tagline, align: 'center' }],
        ['button', { label: 'Get in touch', link: 'mailto:hello@example.com', align: 'center' }],
      ]),
  },
} as const

export type Layout = keyof typeof layouts

const place = (list: [string, Record<string, unknown>][]): Content =>
  list.map(([type, props]) => ({ type, props: { ...props, id: `${type}-${crypto.randomUUID()}` } }))
