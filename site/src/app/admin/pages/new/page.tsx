import type { ComponentProps } from 'react'
import { panel } from '@/admin/panel'

/**
 * The panel's own form for a new page. Written out here because the editor's
 * route beside it, pages/[id], would otherwise take `new` for a page's id.
 */
export default function NewPage({ searchParams }: Pick<ComponentProps<typeof panel.Create>, 'searchParams'>) {
  return <panel.Create params={Promise.resolve({ resource: 'pages' })} searchParams={searchParams} />
}
