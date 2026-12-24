import { listSearch, resourceParams } from '@rsc-kit/press/admin'
import { panel } from '@/admin/panel'

export const params = resourceParams
export const searchParams = listSearch
// each resource's list stored with its heading drawn
export const generateStaticParams = panel.staticParams

export default panel.Index
