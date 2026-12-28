import { sql } from 'drizzle-orm'
import { bigint, boolean, check, index, integer, jsonb, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { Content } from '@/blocks/spec'
import type { Look, SiteLink } from '@/site/look-options'
import type { KeptPage, KeptVersion, KeptWaiting } from '@/site/deleted'
import type { OldLink, OldPage } from '@/import/wordpress'
import type { KeptDraft } from '@/site/waiting'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** One page: its address, what search engines are told, and its blocks. */
export const pages = pgTable('pages', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Its address without the leading slash; `home` is served at /. */
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  /** The picture a shared link to it shows, over the site's own; '' for the site's. */
  shareImage: text('share_image').notNull().default(''),
  /** The owner's CSS for this page alone, after the site's. */
  css: text('css').notNull().default(''),
  published: boolean('published').notNull().default(false),
  /** A published page is shown from here on; null: as soon as it is published. */
  publishAt: timestamp('publish_at', { withTimezone: true }),
  /** And no longer from here on; null: until it is unpublished. */
  unpublishAt: timestamp('unpublish_at', { withTimezone: true }),
  /** Ask search engines to leave it out. */
  noindex: boolean('noindex').notNull().default(false),
  content: jsonb('content').$type<Content>().notNull(),
  /** One more on every save, so a save over someone else's is refused. */
  version: integer('version').notNull().default(1),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * Changes to a page that no visitor sees until they are put live. Beside the
 * page, not in it: what draws the site never reads them.
 */
export const waiting = pgTable('waiting', {
  pageId: uuid('page_id')
    .primaryKey()
    .references(() => pages.id, { onDelete: 'cascade' }),
  draft: jsonb('draft').$type<KeptDraft>().notNull(),
  /** The name of who saved them last. */
  by: text('by').notNull(),
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
})

/** What a page was before a save changed what visitors see: the newest few, to bring back. */
export const pageVersions = pgTable(
  'page_versions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    pageId: uuid('page_id')
      .notNull()
      .references(() => pages.id, { onDelete: 'cascade' }),
    /** The page's version number then. */
    version: integer('version').notNull(),
    draft: jsonb('draft').$type<KeptDraft>().notNull(),
    /** The name of who replaced it. */
    by: text('by').notNull(),
    /** When it was replaced. */
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('page_versions_page').on(t.pageId, t.version)],
)

/** A deleted page and all that went with it, to restore for a while (src/site/deleted.ts). */
export const deletedPages = pgTable(
  'deleted_pages',
  {
    /** The page's own, so links to it work again once it is back. */
    id: uuid('id').primaryKey(),
    title: text('title').notNull(),
    slug: text('slug').notNull(),
    page: jsonb('page').$type<KeptPage>().notNull(),
    /** The changes that waited, if any. */
    waiting: jsonb('waiting').$type<KeptWaiting>(),
    versions: jsonb('versions').$type<KeptVersion[]>().notNull(),
    /** The name of who deleted it. */
    by: text('by').notNull(),
    /** When it was deleted. */
    createdAt: createdAt(),
  },
  (t) => [index('deleted_pages_when').on(t.createdAt)],
)

/** An address that moved, and where its visitors are sent (src/site/redirects.ts). */
export const redirects = pgTable('redirects', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** The old path, /2023/05/hello: decoded, lowercase, no slash after it. */
  from: text('from').notNull().unique(),
  /** A page of the site by its id, so it follows the page, or an address. */
  to: text('to').notNull(),
  createdAt: createdAt(),
})

/** One email from a sign-up block. An address is kept once, lowercased. */
export const signups = pgTable('signups', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  createdAt: createdAt(),
})

/** What a visitor sent with a contact form. */
export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  message: text('message').notNull(),
  /** The page it was sent from: /contact. */
  page: text('page').notNull().default(''),
  createdAt: createdAt(),
})

/** An image in the bucket, to pick again in the editor. */
export const images = pgTable('images', {
  id: uuid('id').primaryKey().defaultRandom(),
  url: text('url').notNull().unique(),
  name: text('name').notNull(),
  /** The address an import copied it from, to copy it once. */
  source: text('source').unique(),
  createdAt: createdAt(),
})

export type Kind = 'post' | 'page'

/** A WordPress site brought over (src/import): one row for each, however often it is run. */
export const imports = pgTable(
  'imports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** The old site's front page. */
    home: text('home').notNull().unique(),
    name: text('name').notNull(),
    /** Where WordPress answers programs: https://example.com/wp-json/. '' for one only ever brought from its export file. */
    root: text('root').notNull(),
    /** Which hundred of each kind to list next; null: all listed, or not wanted. */
    listing: jsonb('listing').$type<Record<Kind, number | null>>().notNull(),
    state: text('state').$type<'running' | 'stopped' | 'done'>().notNull().default('running'),
    /** Why it stopped by itself. */
    problem: text('problem').notNull().default(''),
    /** The menu picked from its export file, until it waits in the site's settings. */
    menu: jsonb('menu').$type<OldLink[]>(),
    /** Its menu, logo or icon was left waiting in the site's settings. */
    offered: boolean('offered').notNull().default(false),
    /** The name of who started it. */
    by: text('by').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex('imports_one_running').on(t.state).where(sql`${t.state} = 'running'`)],
)

/** A post or page of the old site, and what became of it. Kept, so a second run brings only what is new. */
export const importItems = pgTable(
  'import_items',
  {
    importId: uuid('import_id')
      .notNull()
      .references(() => imports.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<Kind>().notNull(),
    /** WordPress's own number for it. */
    number: integer('number').notNull(),
    link: text('link').notNull(),
    title: text('title').notNull(),
    /** The address it gets here. */
    slug: text('slug').notNull(),
    state: text('state').$type<'waiting' | 'done' | 'skipped' | 'failed'>().notNull().default('waiting'),
    /** Visitors of the old site did not see it: it is published by hand alone. */
    hidden: boolean('hidden').notNull().default(false),
    /** Its text from an export file, until it is brought. Without one it is read from the old site. */
    old: jsonb('old').$type<OldPage>(),
    /** The page it became, deleted since or not. */
    pageId: uuid('page_id'),
    /** What a person should look at. */
    notes: jsonb('notes').$type<string[]>().notNull().default([]),
  },
  (t) => [primaryKey({ columns: [t.importId, t.kind, t.number] }), index('import_items_state').on(t.importId, t.state)],
)

/**
 * How the whole site looks and introduces itself: one row, made on the first
 * save. Until then the site has the template's own look (src/site/settings.ts).
 */
export const settings = pgTable(
  'settings',
  {
    id: text('id').primaryKey().default('site'),
    name: text('name').notNull().default(''),
    logo: text('logo').notNull().default(''),
    favicon: text('favicon').notNull().default(''),
    shareImage: text('share_image').notNull().default(''),
    accent: text('accent').notNull().default(''),
    font: text('font').notNull().default('default'),
    radius: text('radius').notNull().default('default'),
    scheme: text('scheme').notNull().default('system'),
    /** The links beside the logo on every page, and what is below it. */
    menu: jsonb('menu').$type<SiteLink[]>().notNull().default([]),
    footerText: text('footer_text').notNull().default(''),
    footerLinks: jsonb('footer_links').$type<SiteLink[]>().notNull().default([]),
    css: text('css').notNull().default(''),
    /** One more on every save, so a save over someone else's is refused. */
    version: integer('version').notNull().default(1),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('settings_one_row', sql`${t.id} = 'site'`)],
)

/** Changes to the settings that no visitor sees until they are put live: one row, or none. */
export const lookWaiting = pgTable(
  'look_waiting',
  {
    id: text('id').primaryKey().default('site'),
    look: jsonb('look').$type<Look>().notNull(),
    /** The name of who saved them last. */
    by: text('by').notNull(),
    at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [check('look_waiting_one_row', sql`${t.id} = 'site'`)],
)

/** What the settings were before a save changed them: the newest few, to bring back. */
export const lookVersions = pgTable('look_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** The settings' version number then. */
  version: integer('version').notNull(),
  look: jsonb('look').$type<Look>().notNull(),
  /** The name of who replaced them. */
  by: text('by').notNull(),
  /** When they were replaced. */
  at: timestamp('at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * When something last ran: the schedule's drain (src/site/schedule.ts) keeps
 * the moment it looked up to, so each date is acted on once.
 */
export const marks = pgTable('marks', {
  name: text('name').primaryKey(),
  at: timestamp('at', { withTimezone: true }).notNull(),
})

/** One-off facts about this site: that its first page was made. */
export const facts = pgTable('facts', { name: text('name').primaryKey(), createdAt: createdAt() })

/** What changed and when, shared by every copy of the app (src/versions.ts). */
export const rscVersions = pgTable('rsc_versions', {
  name: text('name').primaryKey(),
  version: bigint('version', { mode: 'number' }).notNull(),
})

export type Page = typeof pages.$inferSelect
/** A deleted page as its list shows it. */
export type DeletedPage = Pick<typeof deletedPages.$inferSelect, 'id' | 'title' | 'slug' | 'by' | 'createdAt'>
export type Import = typeof imports.$inferSelect
export type ImportItem = typeof importItems.$inferSelect
export type Redirect = typeof redirects.$inferSelect
export type Signup = typeof signups.$inferSelect
export type Message = typeof messages.$inferSelect
export type Image = typeof images.$inferSelect
