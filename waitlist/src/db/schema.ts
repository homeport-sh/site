import { pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'

/** One email on the waitlist. An address is kept once, lowercased. */
export const signups = pgTable('signups', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export type Signup = typeof signups.$inferSelect
