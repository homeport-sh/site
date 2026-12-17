import { bigint, boolean, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import type { Content } from '@/blocks/spec'

const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow()

/** One page: its address, what search engines are told, and its blocks. */
export const pages = pgTable('pages', {
  id: uuid('id').primaryKey().defaultRandom(),
  /** Its address without the leading slash; `home` is served at /. */
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  published: boolean('published').notNull().default(false),
  content: jsonb('content').$type<Content>().notNull(),
  /** One more on every save, so a save over someone else's is refused. */
  version: integer('version').notNull().default(1),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

/** One email from a sign-up block. An address is kept once, lowercased. */
export const signups = pgTable('signups', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  createdAt: createdAt(),
})

/** An image in the bucket, to pick again in the editor. */
export const images = pgTable('images', {
  id: uuid('id').primaryKey().defaultRandom(),
  url: text('url').notNull().unique(),
  name: text('name').notNull(),
  createdAt: createdAt(),
})

/** One-off facts about this site: that its first page was made. */
export const facts = pgTable('facts', { name: text('name').primaryKey(), createdAt: createdAt() })

/** What changed and when, shared by every copy of the app (src/versions.ts). */
export const rscVersions = pgTable('rsc_versions', {
  name: text('name').primaryKey(),
  version: bigint('version', { mode: 'number' }).notNull(),
})

export type Page = typeof pages.$inferSelect
export type Signup = typeof signups.$inferSelect
export type Image = typeof images.$inferSelect
