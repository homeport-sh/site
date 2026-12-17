import { sqlVersions } from '@rsc-kit/core/changed'
import { database } from '@/db'

// Where `changed()` is written down: in Postgres, so a page saved on one copy
// of the app is new on every other. No LISTEN: it needs a connection held
// open, which a pooled database does not give, and nothing here waits on one.
export const versions = () =>
  sqlVersions({
    dialect: 'postgres',
    placeholder: (n) => `$${n}`,
    query: (text, params) => database().$client.unsafe(text, params as unknown[]),
  })
