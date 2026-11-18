# Architecture

How RoboSous fits together. Sections marked **(planned)** describe structure that
doesn't exist in the code yet; each is rewritten to match the code when it lands.

## Today

A Next.js 16 App Router app: `app/layout.tsx` loads the fonts and a placeholder
`app/page.tsx` shows a button. The design tokens (colors, radius, fonts) are CSS
variables in `app/globals.css`. shadcn/ui components are in `components/ui`. Drizzle
is set up for Neon Postgres: the schema is `db/schema.ts`, drizzle-kit generates
migrations from it into `drizzle/` (configured in `drizzle.config.ts`), and
`db/migrate.ts` applies them. The four setup tables exist; there is no app-side
database client yet. No data, no screens yet.

## Shape of the app (planned)

One Next.js app serves three things: phone screens for the daily routine (Today,
Adjust, Count, Prep, Sales), tablet screens for Setup, and a printable prep sheet.

```
POS CSV ─┐                      ┌─ Today / Adjust   (covers forecast)
Weather ─┼─▶ Postgres (Neon) ──▶├─ Count            (on-hand by container)
Chef     ┘     via Drizzle      └─ Prep / Print     (batches to make)
```

- **Forecast logic is plain functions** with no I/O: covers and prep amounts in, numbers
  out. Screens and Server Actions call them; tests cover them directly.
- **Reads happen in Server Components; writes in Server Actions.** Each action
  validates its input before touching the database.
- **The database is the only state.** There is no client-side store beyond form state.

## Data

Ten Postgres tables in three groups. The restaurant is the umbrella; only the four
tables directly under it carry `restaurant_id`. The setup group is in `db/schema.ts`;
the other two are **(planned)**.

| Group                     | Tables                                                     |
| ------------------------- | ---------------------------------------------------------- |
| Setup, set once           | `restaurant`, `dish`, `recipe`, `dish_component`           |
| Anticipated, each morning | `service_forecast`, `item_count`, `prep_list`, `prep_item` |
| Recorded, after service   | `service_record`, `dish_sale`                              |

Invariants the code relies on:

- **(planned) A forecast and a record for the same night match on restaurant + date +
  service**, not a foreign key, because imported history has no forecast.
- **(planned) App and chef values come in pairs on the forecast side** (`walk_ins_app` /
  `walk_ins_chef`, `batches_app` / `batches_chef`, …). The chef column is null until
  edited; "Reset to app" sets it back to null.
- **Counts, pars and prep amounts are in the recipe's container** (e.g. ⅓ pan 6", qt
  deli). Servings per container = `servings_per_batch` ÷ `containers_per_batch`.
- **A recipe's `prep_type` decides which amounts it has**, enforced by the
  `recipe_kind` check. A forecast recipe has `servings_per_batch`, and its optional
  `par` is the minimum before service. A par recipe has no servings; `par` is what it
  is made back up to, and the optional `min_level` is "prep when below".
- **Dish components use forecast recipes only.** The database doesn't enforce it:
  a composite foreign key would need `prep_type` copied onto `dish_component`, so
  writing a component and switching a recipe with components to `par` both have to
  check it.
- **(planned) No `item_count` row means not counted**, which the prep math treats as 0 on hand.
- **(planned) The raw POS report is kept as `jsonb` and never edited**; anything the forecast
  reads is a real column.

## Forecast rules (planned)

- **Covers** = reservations × show rate + walk-ins, where walk-ins are that weekday's
  average, less a fixed amount when the patio is closed and another in rain or storm.
  The show rate and both adjustments are named constants until there is enough history
  to measure them.
- **Forecast recipes:** need = dishes forecast × servings per plate. With a minimum
  before service, the target is the higher of need and minimum. Shortfall = target − on
  hand.
- **Par recipes** (condiments): below "prep when below", or with no minimum set, make
  back up to par. Their use never reaches the POS, so dish sales don't drive them.
- **Batches:** a shortfall of ½ batch or less rounds up to ½; anything more rounds up to
  whole batches.
