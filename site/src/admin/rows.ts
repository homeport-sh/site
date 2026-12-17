import { asc, count, desc, eq, ilike, or, type SQL } from 'drizzle-orm'
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core'
import type { ListPage, ListQuery } from '@rsc-kit/press'
import { database } from '@/db'

type Rows = PgTable & { id: PgColumn; createdAt: PgColumn }

/** The list, find and count a press table asks of a drizzle table: searched, sorted and paged by the database. */
export function rows<Row>(table: Rows) {
  const column = (name: string) => (table as unknown as Record<string, PgColumn>)[name]
  return {
    async list({ q, searchable, sort, dir, page, perPage }: ListQuery): Promise<ListPage<Row>> {
      const like = `%${(q ?? '').replace(/[\\%_]/g, '\\$&')}%`
      const where: SQL | undefined = q ? or(...searchable.map((name) => ilike(column(name), like))) : undefined
      const by = sort ? column(sort) : table.createdAt
      const order = sort && dir === 'asc' ? asc(by) : desc(by)
      const db = database()
      const all = db.select().from(table).where(where).orderBy(order, asc(table.id))
      const [found, [{ total }]] = await Promise.all([
        perPage === null ? all : all.limit(perPage).offset((page - 1) * perPage),
        db.select({ total: count() }).from(table).where(where),
      ])
      return { rows: found as Row[], total }
    },
    async find(id: string): Promise<Row | null> {
      if (!/^[0-9a-f-]{36}$/i.test(id)) return null
      return ((await database().select().from(table).where(eq(table.id, id)))[0] as Row | undefined) ?? null
    },
  }
}
