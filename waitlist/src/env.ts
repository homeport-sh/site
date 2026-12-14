import * as z from 'zod'
import { createEnv } from '@t3-oss/env-core'

// Every variable the app reads, checked once when the server starts. Server
// code imports `env` from here, never process.env.
//
// On homeport, DATABASE_URL is set when the app is created with its
// database, and SITE_TITLE / SITE_TAGLINE are what the new-app page asked.
const processEnv: Record<string, string | undefined> = typeof process === 'undefined' ? {} : process.env

export const env = createEnv({
  server: {
    NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
    // The Postgres the sign-ups are kept in.
    DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\//, 'must be a postgres:// url'),
    // The product's name: the page's heading and its title.
    SITE_TITLE: z.string().trim().min(1).max(80).default('Something new is coming'),
    // One line under the heading.
    SITE_TAGLINE: z
      .string()
      .trim()
      .max(200)
      .default('Leave your email and we will tell you the day it opens.'),
  },
  clientPrefix: 'VITE_',
  client: {},
  runtimeEnv: { ...processEnv, ...import.meta.env },
  emptyStringAsUndefined: true,
  // The build (package.json) sets SKIP_ENV_VALIDATION=1: homeport builds
  // without the database's variables, which are the running app's, and a
  // template's build is shared by every app made from it. The server checks
  // them when it starts (instrumentation.ts).
  skipValidation: !!processEnv.SKIP_ENV_VALIDATION,
})
