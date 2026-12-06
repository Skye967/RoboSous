# CLAUDE.md

Guidance for Claude Code working in this repo.

## What this is

RoboSous, a phone-first prep-forecasting app for restaurant kitchens. Each morning it
tells the sous chef how many covers to expect tonight and what to prep, from
reservations, past sales, weather and what's already on hand. The MVP is a demo a
working chef would recognise as real. A second tool, RoboSous Order at `/order`, turns
the nightly inventory count into an order list. How the pieces fit is in
[ARCHITECTURE.md](ARCHITECTURE.md).

Planning and process live **outside** the repo, in the parent directory:

| File                | What                                                        |
| ------------------- | ----------------------------------------------------------- |
| `../DEVOPS.md`      | The work process, end to end. **Follow it for every task.** |
| `../TASKS.md`       | Build plan: task order, branch names, done-when lines       |
| `../DECISIONS.md`   | Why the project is built this way                           |
| `../ORDER_TASKS.md` | The order tool's build plan                                 |
| `../ORDER_PLAN.md`  | The order tool's rules, design and data model               |

Claude builds; Skye reviews. Ask before every commit and again before every push.

## Stack

@AGENTS.md

Next.js 16 (App Router), TypeScript, Tailwind 4. Deployed on Vercel.

**Package manager is `bun`.** Never run `npm`/`pnpm`/`yarn` here — it creates a
competing lockfile. Use `bun install`, `bun add`, `bun run dev`, `bun run build`, and
`bunx` instead of `npx`.

Tailwind 4 is configured in CSS (`@theme` in `app/globals.css`); there is no
`tailwind.config`.

The design's colors are tokens in `app/globals.css`: style with their utilities
(`bg-primary`, `text-muted-foreground`, `bg-sage-tint`), never hex values. Terracotta
text uses `text-primary-text` (hover `text-primary-text-strong`): `text-primary` is
4.2:1 on the background, below AA, so `primary` is for fills. White on a `primary`
fill is 4.5:1, AA with nothing to spare, so never lighten it with opacity
(`bg-primary/90` is 3.9:1); hover darkens to `bg-primary-text`. Quantities use
`tabular-nums`. Titles and dates use `font-heading` (Fraunces); everything else is DM
Sans by default.

Hex is unavoidable where CSS doesn't reach: `app/manifest.ts`, the `viewport` theme
color in `app/layout.tsx`, and `app/icon.svg`. Each names the token it mirrors; change
them with it, and re-render the icon PNGs (`public/icon-*.png`, `app/apple-icon.png`)
with `bun run icons` when `app/icon.svg` changes.

The database is Neon Postgres through Drizzle. Change the schema in `db/schema.ts`, run
`bun run db:generate`, and commit everything it writes to `drizzle/`, `meta/` included.
`bun run db:generate --custom` writes an empty migration for SQL Drizzle can't express.
Use these scripts, not `bunx drizzle-kit`. `db:migrate` runs `db/migrate.ts`, because
`drizzle-kit migrate` exits without printing why a migration failed. Both run under
Bun, which reads `.env.local` (filled by `vercel env pull .env.local`) unless
`NODE_ENV=test`, and a variable already set in your shell wins over it.

Development, Preview and Production share one Neon database, so `bun run db:migrate`
from any branch changes the live schema. It runs only migrations newer than the last
one the database recorded, without comparing contents: an applied migration is final,
so change it with a new one. Keep unmerged migrations to one branch at a time, since an
older one is skipped without an error.

The app connects through `db/index.ts` on Neon's pooled `DATABASE_URL`; the scripts
in `db/` connect through `db/direct.ts` on the unpooled `DATABASE_URL_UNPOOLED`.

`bun run db:seed` runs `db/seed.ts`, which loads the demo bistro through `seedDemo` in
`db/demo.ts`: its recipes, dishes and components, and the `NIGHTS` nights (in
`db/demo.ts`) before the day it runs, with their sales and, from the second night on,
the forecast the app would have saved. It also loads the order tool's guide, `SHEET` in
`db/demo.ts`, and the counts and order lines of the `ORDER_DAYS` business days before
today's business date (`businessDate` in `lib/business-date.ts`). Like `db:migrate`
it reads `.env.local`, so by default it writes to the shared live database. It skips
the bistro if a restaurant already exists, and the order guide and history if the
restaurant has a vendor or a submitted count; to load it into another database, set
`DATABASE_URL_UNPOOLED` in your shell. A database seeded before the seed saved
forecasts has none for its past nights, so Sales' accuracy chart starts from the first
night saved through Adjust.

Restaurant → Settings → Reset demo (`resetDemo` in
`app/(tabs)/restaurant/settings/actions.ts`) empties every table and reseeds through
`seedDemo` in one transaction, dated from the day it's pressed, then deletes the photos
the cleared counts held from Blob. It refuses a reset within five minutes of the
restaurant's `created_at` (every reset recreates the restaurant). It runs on the shared
database and Blob store, so it clears local and preview data too.

Count sheet photos are kept in a private Vercel Blob store through `@vercel/blob`,
which signs in with `VERCEL_OIDC_TOKEN` and `BLOB_STORE_ID` from `.env.local`. The
token is short-lived, so run `vercel env pull .env.local` again when Blob calls fail
locally. The store is private, so the browser shows a photo only through
`app/order/count/photo/route.ts`, never by its blob url; on the server,
`app/order/count/read.ts` loads each page from Blob to read it.

Count sheets, and an order guide imported as a PDF or photo, are read by the Claude
API through `@anthropic-ai/sdk`, in `app/order/claude.ts` (called by
`app/order/count/read.ts` and `app/order/guide/read.ts`), with `ANTHROPIC_API_KEY`
from `.env.local` locally and the Vercel project's environment variables elsewhere. The key is server-side only: never
a `NEXT_PUBLIC_` variable, and never imported into client code. Check model and SDK
usage against the `claude-api` skill when changing it.

shadcn/ui components live in `components/ui`, added with `bunx shadcn add <name>`.
They're generated code in the repo, so edit them to match the design. `shadcn add`
asks before overwriting an existing file, including one it pulls in as a dependency
(adding `dialog` rewrites `button.tsx`); answer no, and never pass `--overwrite`,
which replaces them without asking.

## The bar

Modern best practice for the stack, secure by default, and not over-engineered: the
simplest design that meets the task, nothing speculative, no abstraction until a
second caller needs it. Don't add a dependency for something a few lines would do.

## Security

- **Validate at every boundary.** Anything from a request, form, CSV upload or third-party
  API is untrusted until parsed against a zod schema. Server Actions and route handlers
  check their input themselves; the UI's checks are a convenience, not a guard.
- **Database access only through Drizzle**, which parameterises every query. No string-built
  SQL.
- **Server-only code stays on the server.** Modules that touch the database or secrets
  import `server-only`, so a client import fails the build. `db/connect.ts`,
  `db/direct.ts` and `db/demo.ts` can't, because the Bun scripts in `db/` load them.
  The app reaches `db/connect.ts` only through `db/index.ts`, which does, and never
  imports `db/direct.ts`.
- **Errors shown to users carry no internals** — no stack traces, SQL or env values.

## Secrets

Keys and connection strings come from env, never the source. Real values go in
`.env.local`, which is gitignored; `.env.example` lists every variable with
placeholders only. Never commit a filled-in env file or print a real key into a commit,
comment, or PR body. Preview and production read the Vercel project's environment
variables, not `.env.local` — a new variable has to be added there before a preview
build can use it.

## Code style

Match surrounding code. Don't introduce a second way to do something that already has
one.

Prettier owns formatting and Tailwind class order: run `bun run format` before
committing, and don't hand-order classes.

Tests are Vitest, run with `bun run test`. Not `bun test`: that is Bun's built-in
runner, a different tool.

CI (`.github/workflows/ci.yml`) runs `bun run lint`, `bun run format:check` and
`bun run test`, checks that `bun run db:generate` has nothing to write, and runs
`bun run build` on every PR; run them before pushing. The build gets a placeholder
`DATABASE_URL`, which `db/index.ts` requires at import; nothing connects to it, because
database reads wait for a request.

## Docs in the repo

`CLAUDE.md` (how to work here) and `ARCHITECTURE.md` (how the app fits together) are
updated in the same branch as any change that makes them wrong. A task that adds a
folder, a table, a data flow or a command checks both before it's done.

### Comments

**A comment is what the code cannot say. Short because history is gone, not because
detail is.** Length is an output of the filter below, not a budget: cutting mechanism to
hit a length is how a comment turns into a pointer.

**Keep** — the four things a comment is for, each answered _in the code_:

1. **Why this shape?** — the constraint that rules out the obvious simpler version.
2. **How does it work?** — the mechanism, when it spans more than the reader can see at
   once. Mechanism, never a restatement of the line beneath it.
3. **What is still true but not visible?** — a live limitation, an invariant, an
   accepted cost, stated as a fact rather than pointed at.
4. **What else must change with it?** — a coupling nothing enforces. This one _is_ a
   reference, and must name a real symbol.

**Cut** — history (what the code used to be, what was tried, which bug prompted it),
provenance (task ids, PR numbers), restatement, and reassurance ("note that",
"obviously", "this is safe").

**Three things earn a reference:** a symbol; a fact already stated and then sourced; or
an invariant — but only from a doc that ships with the code, such as `ARCHITECTURE.md`
or a migration. `../TASKS.md` and `../DECISIONS.md` live outside the repo and a
contributor cannot open them, so an invariant sitting there is moved in, not cited.
State the invariant, then name the doc — never the name alone.

**Two tests.**

_Cover and reread_ — does it explain itself? Cover every reference except the couplings
and ask whether you can still understand the code. If not, the comment is broken.

_Check, don't recall_ — is it true? Verify every claim about anything outside this file
against that thing as you write it. Two shapes account for nearly every false comment:

- An **absolute** — only, never, every, nothing, the one, guarantees — which a single
  counterexample falsifies. If you have not checked exhaustively, weaken it: the weaker
  sentence is usually shorter and always truer.
- A **named reference** — open the file and find the sentence. Existence is not support;
  a heading can be present and still not carry your point. Schema objects are
  cumulative, so read the latest migration that touches one, not the one that created
  it.

**Name the coupling; don't describe the guard.** _"Mirrors `forecast.ts`'s
`SHOW_RATE`"_ is a fact a reader can check. _"TestX catches an edit here"_ is a claim
about program behaviour that drifts the moment either side moves, and the test's own
name already carries it. If you do name a guard, you have run it and watched it fail.
