import { defineCommand } from '@rsc-kit/core/commands'
import { database } from '@/db'
import { drain } from '@/site/drain'

// homeport runs this when the schedule may have work: after a save, and at
// the next date the last run named, and while an import has pages left
// (src/site/drain.ts).
export const description = 'Show the pages whose date came, go on with an import, and say when the next date is'

export default defineCommand(async () => {
  try {
    await drain()
  } finally {
    await database().$client.close()
  }
})
