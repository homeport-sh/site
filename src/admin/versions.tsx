import Link from '@rsc-kit/core/Link'
import { When } from '@/admin/when'

/** Earlier versions, newest first, each with a link to look at it. */
export function Versions({ rows, under, none }: { rows: { id: string; title?: string; by: string; at: Date }[]; under: `/admin/${string}`; none: string }) {
  if (rows.length === 0) return <p>{none}</p>
  return (
    <ul className="divide-y rounded-md border">
      {rows.map(({ id, title, by, at }) => (
        <li key={id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
          <span>
            {title && <span className="block font-medium">{title}</span>}
            <span className="text-muted-foreground">
              On the site until <When at={at.toISOString()} />, when {by} changed it
            </span>
          </span>
          <Link href={`${under}/${id}`} className="underline underline-offset-4">
            Look at it
          </Link>
        </li>
      ))}
    </ul>
  )
}
