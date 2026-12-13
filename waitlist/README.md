# Waitlist

A coming-soon page that collects emails into Postgres. A homeport template:
created from the dashboard with its database, live in under a minute.

- `/`: the product's name, one line, and the sign-up form. Kept by the edge
  (`revalidate`), so a visit doesn't wake the app; only a sign-up does.
- A sign-up is kept once per address, lowercased. Signing up twice looks the
  same as once, so the form never tells a stranger who is on the list.
- `./app migrate` creates the tables; homeport runs it before each release.

## Settings

| Variable | |
|---|---|
| `DATABASE_URL` | set by homeport with the app's database |
| `SITE_TITLE` | the product's name (heading and page title) |
| `SITE_TAGLINE` | the line under it |

## Working on it

```sh
bun install
createdb waitlist && cp .env.example .env
bun run build && bun .output/server/commands.mjs migrate
bun run dev
createdb waitlist_test && bun run check     # tests use TEST_DATABASE_URL or waitlist_test
```

A schema change: edit `src/db/schema.ts`, then `bunx --bun drizzle-kit generate`.
