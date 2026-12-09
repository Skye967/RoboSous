# RoboSous

RoboSous helps a restaurant kitchen answer two questions from a phone: what do we prep
for tonight, and what do we order for tomorrow?

**[Try the live demo](https://robo-sous.vercel.app).** There's no login, and everyone
shares one restaurant, so change anything you like. Restaurant → Settings → Reset demo
puts it back.

- **The prep tool** (`/`) forecasts tonight's covers (guests served) from bookings, past
  sales and the weather, then turns them and what's already on hand into a prep list.
- **The order tool** (`/order`) reads a photo of the handwritten inventory sheet, lets
  the chef correct it, and builds an order list by vendor. It works from the order
  guide, the list of everything the restaurant buys.

## How it fits together

```mermaid
flowchart LR
  chef(["Chef's phone or tablet"])

  subgraph app["One Next.js app on Vercel"]
    prep["Prep tool"]
    order["Order tool"]
  end

  weather["Open-Meteo<br/>weather"]
  db[("Neon Postgres")]
  blob["Vercel Blob<br/>sheet photos"]
  claude["Claude API<br/>reads sheets"]

  chef -->|"bookings, counts, sales CSV"| prep
  chef -->|"sheet photos, order guide"| order
  weather --> prep
  prep <--> db
  order <--> db
  order <--> blob
  order <--> claude
```

Server Components read the database and Server Actions write to it. The forecast and
order math are plain functions in `lib/`, with no I/O and a test beside each file.

## Design choices

- **The forecast is arithmetic, not a model.** A chef can check every number, and it
  works with little history. The cost is precision: the no-show rate and the rain effect
  are constants until there's enough history to measure them.
- **AI reads the paper and stops there.** Claude turns a photo into rows, and the chef
  reviews them before they count. Handwriting will be misread, so the review screen
  keeps the photo one tap away instead of showing confidence scores.
- **The chef always wins.** On forecasts, prep batches and order amounts, an override is
  saved beside the app's number, not over it, so it can be undone. The cost is a second
  column for each.
- **The prep list holds still.** It's saved when it's built, so the app's batches don't
  change under the cooks mid-shift. When tonight's numbers, counts, dishes or active
  recipes change, the app says it's out of date and asks for a rebuild.
- **One shared database, no accounts.** Anyone can try the demo, and there's no sign-in
  or permissions code to carry. The cost is that previews share its data too.

## Run it locally

You need [Bun](https://bun.sh) and Node 22 (22.12 or later) or 24.

**With access to the Vercel project:**

```bash
bun install
bunx vercel link                  # pick the existing robo-sous project
bunx vercel env pull .env.local
bun run dev                       # http://localhost:3000
```

> [!WARNING]
> Those variables point at the live demo's database and photo store, so anything you
> save in the app changes the demo, as do `db:migrate`, `db:seed` and Reset demo.

**With your own Postgres:**

```bash
bun install
cp .env.example .env.local        # set both database URLs (local: same, sslmode=disable)
bun run db:migrate
bun run db:seed
bun run dev
```

The prep tool needs no other keys. Importing an order guide from a PDF or photo needs an
Anthropic key. Taking inventory, and so building an order list, needs that and a Vercel
project of your own with a private Blob store: link it, run `bunx vercel env pull
.env.vercel` and copy `BLOB_STORE_ID` and `VERCEL_OIDC_TOKEN` across. Pulling straight
to `.env.local` would overwrite your database URLs. The token is short-lived, so pull
and copy it again when photo calls fail.

### Commands

| Command               | What it does                                       |
| --------------------- | -------------------------------------------------- |
| `bun run dev`         | Start the app                                      |
| `bun run build`       | Build for production                               |
| `bun run test`        | Run Vitest                                         |
| `bun run lint`        | Run ESLint                                         |
| `bun run format`      | Run Prettier; `format:check` only checks           |
| `bun run db:generate` | Write a migration after changing `db/schema.ts`    |
| `bun run db:migrate`  | Apply migrations                                   |
| `bun run db:seed`     | Load the demo restaurant, skipping what's there    |
| `bun run icons`       | Redraw the app icons after changing `app/icon.svg` |

## Built with

Next.js 16, React 19, TypeScript, Tailwind 4 with shadcn/ui, Drizzle on Neon Postgres,
zod and Vitest.

## More

- [ARCHITECTURE.md](ARCHITECTURE.md): how each part works, and the rules the data has to
  keep.
- [CLAUDE.md](CLAUDE.md): conventions for working in this repo.
