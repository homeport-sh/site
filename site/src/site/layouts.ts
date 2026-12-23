import type { Content } from '@/blocks/spec'

const PROMPT = 'Say what this service does and who it’s for.'

/**
 * What a new page can start as. Copied into the page: changing one here
 * changes no page. The order is New app's too (homeport.yaml), its first one
 * chosen until another is.
 */
export const layouts = {
  business: {
    label: 'Business',
    // Prompts to write over, never made-up services or answers.
    content: (title: string, tagline = 'Say in one line what you do and who it’s for.'): Content =>
      place([
        ['hero', { eyebrow: '', heading: title, highlight: '', lead: tagline, align: 'left' }],
        ['button', { label: 'Contact us', link: '/contact', align: 'left' }],
        [
          'features',
          {
            heading: 'What we do',
            items: [
              { title: 'First service', text: PROMPT },
              { title: 'Second service', text: PROMPT },
              { title: 'Third service', text: PROMPT },
            ],
          },
        ],
        [
          'questions',
          {
            heading: 'Questions and answers',
            items: [
              { question: 'A question customers ask', answer: 'Answer it in a sentence or two.' },
              { question: 'Another question', answer: 'Answer it in a sentence or two.' },
            ],
          },
        ],
      ]),
  },
  waitlist: {
    label: 'Waitlist',
    content: (title: string, tagline = 'Leave your email and we will tell you the day it opens.'): Content =>
      place([
        ['hero', { eyebrow: 'Waitlist open', heading: title, highlight: '', lead: tagline, align: 'left' }],
        ['signup', { heading: '', note: 'One email when it opens. Nothing else.', done: '' }],
      ]),
  },
  'coming-soon': {
    label: 'Coming soon',
    content: (title: string, tagline = 'We are getting ready. Come back soon.'): Content =>
      place([
        ['hero', { eyebrow: 'Coming soon', heading: title, highlight: '', lead: tagline, align: 'center' }],
        ['button', { label: 'Get in touch', link: 'mailto:hello@example.com', align: 'center' }],
      ]),
  },
  blank: {
    label: 'Blank',
    content: (title: string, _tagline?: string): Content => place([['hero', { eyebrow: '', heading: title, highlight: '', lead: '', align: 'left' }]]),
  },
} as const

export type Layout = keyof typeof layouts

/** The page a business's "Contact us" goes to, made beside its home page. */
export const contactPage = (): Content =>
  place([
    ['hero', { eyebrow: '', heading: 'Contact us', highlight: '', lead: 'Send us a message.', align: 'left' }],
    ['contact', { heading: '', note: '', done: '' }],
  ])

const place = (list: [string, Record<string, unknown>][]): Content =>
  list.map(([type, props]) => ({ type, props: { ...props, id: `${type}-${crypto.randomUUID()}` } }))
