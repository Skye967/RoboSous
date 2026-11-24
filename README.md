# RoboSous

A phone-first prep-forecasting app for restaurant kitchens: tonight's covers and what to
prep, from reservations, past sales, weather and what's on hand.

## Development

```bash
bun install
vercel env pull .env.local  # Vercel's Development variables into .env.local
bun run dev                 # http://localhost:3000
bun run build
bun run lint
bun run format
bun run format:check
bun run test                # Vitest; `bun test` is Bun's own runner, not this
bun run icons               # after changing app/icon.svg
bun run db:generate         # after changing db/schema.ts
bun run db:migrate          # changes the database Preview and Production also use
bun run db:seed             # loads the demo bistro, its order guide and history there too; skips a part with data
```

How it fits together: [ARCHITECTURE.md](ARCHITECTURE.md).
