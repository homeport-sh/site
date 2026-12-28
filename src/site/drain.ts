import { runImport } from '@/import/run'
import { runSchedule } from './schedule'

/** How long an import works in one go: well inside the time homeport gives a run. */
const STRETCH = 4 * 60_000

/** All the work homeport's queue has for this site: the pages whose date came, then an import that is running. Prints homeport's line. */
export async function drain({ log = console.log }: { log?: (line: string) => void } = {}): Promise<void> {
  const { processed, nextDue } = await runSchedule()
  const until = Math.min(Date.now() + STRETCH, nextDue ? nextDue * 1000 : Infinity)
  const brought = await runImport(new Date(until))
  log(`homeport-queue: processed=${processed + brought.processed} failed=0 waiting=${brought.waiting} next_due=${nextDue}`)
}
