# Architecture

How RoboSous works, and the rules the code relies on. For what it is and a diagram,
start with [README.md](README.md). **(planned)** marks what the code doesn't do yet.

- [Where things are](#where-things-are)
- [How the code is arranged](#how-the-code-is-arranged)
- [The prep tool](#the-prep-tool) and [its forecast rules](#forecast-rules)
- [The order tool](#the-order-tool)
- [Data](#data)
- [Weather](#weather)
- [The demo](#the-demo)

## Where things are

| Path                    | What                                                                                 |
| ----------------------- | ------------------------------------------------------------------------------------ |
| `app/(tabs)`            | The prep tool: Today (`/`), Adjust, Count and Prep                                   |
| `app/(tabs)/restaurant` | Its Restaurant tab: Sales, Dishes, Recipes and Settings                              |
| `app/order`             | The order tool: Today, Count, the order list (`list`), Guide and History             |
| `components`            | The tab bar and tool switcher both tools use; shadcn/ui in `components/ui`           |
| `lib`                   | The math, tested beside it, plus the weather and the reads several screens share     |
| `db`                    | Schema (`schema.ts`), connections, and the scripts that migrate and seed             |
| `drizzle`               | Migrations, generated from the schema                                                |
| `app/globals.css`       | The design tokens: colors, radius and fonts                                          |
| `next.config.ts`        | Upload size limit, and redirects from the Restaurant tab's old `/sales` and `/setup` |

A screen's folder holds its `page.tsx`, usually with its client components and its
Server Actions (`actions.ts`). Related screens share some of these.

## How the code is arranged

- **The math is plain functions:** plain data in, plain data out, no I/O, each file
  tested beside it.

  | File in `lib/`                   | Works out                                              |
  | -------------------------------- | ------------------------------------------------------ |
  | `covers.ts`, `prep.ts`           | Tonight's covers, and the batches to make              |
  | `sales.ts`, `accuracy.ts`        | The POS import, and forecast against actual            |
  | `order.ts`                       | Order amounts, and how lists and counts are grouped    |
  | `order-merge.ts`                 | A sheet's pages and an imported guide, matched by name |
  | `guide-import.ts`                | An order guide from a CSV, PDF or photo                |
  | `csv.ts`                         | A CSV's header and rows, for both imports              |
  | `business-date.ts`, `history.ts` | The order tool's day, and History's weeks and months   |

- **Reads happen in Server Components and never write.** A read that needs the clock or
  the database first waits for the request, through `io()` or the page's `searchParams`,
  inside `<Suspense>`, so the build prerenders only the shell around it. A
  `"use cache"` function keeps what it reads with its result, and is called only after
  a read that waited.
- **Writes happen in Server Actions.** Each validates any input with zod before touching
  the database, and revalidates the screens that show what it changed.
- **Saved data lives in the database, and sheet photos in Blob.** Unsaved work is only
  in the browser, and a reload loses it. Next can keep a screen mounted but hidden after
  the chef leaves it (`cacheComponents` in `next.config.ts`), so clear any state that
  shouldn't be there on return, in a `useLayoutEffect` cleanup or with a `key` that
  changes when the screen should start fresh.
- **A save shows at once and is put back if it fails**, with an error, on the screens
  that save per tap, such as Count.
- **One restaurant.** There's no login; both tools use the first restaurant in the
  database (`demoRestaurant` and `getTonight` in `lib/tonight.ts`).

## The prep tool

### Tonight's forecast

Today and Adjust show tonight's covers and weather, through `getTonight` in
`lib/tonight.ts`. Today never writes. Adjust saves the chef's bookings, walk-ins and
weather to tonight's `service_forecast` row with `saveTonight`.

**Saved values win.** Each number shown is the chef's if set, then the saved app value,
and only then a live one. Whatever first creates tonight's row therefore saves the app's
own walk-ins and weather with it, whether that's Adjust or Count's first save.

`saveTonight`, `saveCount`, `savePrepItem` and `buildPrepList` refuse a page rendered
for another date, so a screen left open overnight can't write to the wrong night.

### Count and the prep list

Count saves each recipe's amount on hand to `item_count`. Build prep list waits for the
counts still saving, then runs `buildPrepList`, which writes a `prep_item` per active
recipe and needs tonight's saved `covers`.

Building again recalculates the app's batches and keeps the chef's batches, notes and
done checks. Until then the app's batches stay as saved, so they don't shift under the
cooks, and Prep says the list is **out of date** when tonight's row, a count, an active
recipe or a dish was saved after the last build began, or an active recipe has no line.
It compares `updated_at` times, so a save that changed nothing counts too.

Counts are in the recipe's container, so changing the container deletes tonight's count
of that recipe, and Count asks for it again.

Prep's print sheet is the same list, shown only in print (`PrintSheet` in
`app/(tabs)/prep/prep-list.tsx`).

### Sales

The chef imports sales from a POS CSV. `parseSalesCsv` in `lib/sales.ts` takes one or
many nights, a row per item, with columns found by header: `date`, `item`, `qty`,
`covers` (repeated on each row of a night) and optional `reservations`. A file with any
bad row is refused whole, naming the row. Dates after today or implausibly old are bad
rows; one very old date would fail the weather lookup for every night in the file.

**A re-import replaces only what the POS provides:** the raw report, covers, the dish
lines, and reservations when the export has them. Weather is filled only where missing.
If it would change the chef's edits, the app asks first. A night whose new covers would
fall below the reservations it keeps is refused.

Forecast accuracy compares each night's saved forecast with its recorded covers.

### Dishes and recipes

Recipes and dishes are switched off with `active`, not deleted, because past nights
refer to them. Taking a special off the menu offers to switch off the recipes no other
dish on the menu uses; putting it back switches its recipes on too.

Switching a recipe to par removes it from every dish (`switchRecipeType`), because only
forecast recipes belong on a plate.

### Forecast rules

- **Covers** = bookings × show rate + walk-ins. Walk-ins average every past night with a
  walk-in figure, less a fixed number in rain or storm, floored at 0. The chef's
  walk-ins, when set, replace the app's. `SHOW_RATE` and `BAD_WEATHER_WALK_INS` in
  `lib/covers.ts` are placeholders until there's enough history to measure them.
- **Dishes** = covers × the dish's mix, its sales ÷ covers on every night from its first
  sale on. Counting from the first sale keeps a new dish from being diluted by nights it
  wasn't on the menu. Until that sale, a special uses the chef's estimate and a regular
  dish forecasts 0.
- **Forecast recipes** need, summed over dishes, the dishes forecast × servings per
  plate ÷ servings per container. The target is that, or the minimum before service if
  higher; the shortfall is the target less what's on hand.
- **Par recipes**, such as condiments, go back up to par when below "prep when below",
  or every day if that isn't set. They're refilled without being rung in, so sales can't
  drive them.
- **Batches** round up to the next half. The chef's number, when set, wins.

## The order tool

The paper sheet becomes an order list in four steps: photograph, read, review, submit.
All four belong to one business day, which locks at 4am.

### The order guide

The guide lists every item the restaurant buys, with its vendor, unit and optional par.
It's edited by hand or imported from a CSV, parsed in the browser, or a PDF or photo,
which Claude reads and the app doesn't keep. Either way the chef reviews what's new or
changed. Saving merges the items again against the current guide, so existing pars are
kept.

Editing an item also updates its lines on today's count and order list
(`writeGuideItem` in `app/order/guide/write.ts`). Earlier days keep their own copies.

### Photographing the sheet

The phone redraws each photo to fit a Server Action's size limit; a PDF goes as it is.
Pages save one at a time, in order, to a private Vercel Blob store. Each page's id is
made on the phone, so retrying after a lost reply doesn't add it twice. Photos are
served only through `app/order/count/photo/route.ts`, which checks that one of the
restaurant's counts holds the photo.

### Reading it

`readSheet` sends every page not yet read to Claude at once. The call is `readFile` in
`app/order/claude.ts`, which the guide import shares. The rows are merged into one line
per item, matched to the guide by name, and summed into the draft count, so the chef's
edits survive a later page.

- **A page that can't be read**, including a PDF the API refuses or a reply that hits
  the length limit, is named, and the chef can retake it or carry on. It's still marked
  as tried (`read_photos`), since the chef may enter its items by hand.
- **A page missing from the store** stops the read until the chef retakes or removes it.
  Other Blob, network or API failures stop it with Try again.
- **Retaking or removing a page already tried**, readable or not, clears every line, the
  chef's edits included. Once summed, one page's items can't be told from another's.
- **The read takes minutes**, so before saving, it checks that the day hasn't ended and
  that nothing was submitted or re-photographed meanwhile. `maxDuration` in
  `app/order/layout.tsx` gives it the time.

### Reviewing and submitting

The chef corrects the count against the photos. A name that isn't in the guide has to
be matched to an item, added to the guide or removed; until then, or while a page is
unread, the count can't be submitted.

Submitting locks the pages and builds the order lines (`buildOrderList`). Counts can
still change afterwards, and `followCount` updates the matching order line.

### The order list

The app orders what's missing, `max(0, ceil(par − count))`, for counted items only. An
item without a par gets its amount from the chef. The chef can change amounts, move an
item to another vendor or add one, for that day alone; the guide doesn't change. If a
count changes after the chef set an amount, the chef's amount stays and the line says
what the app would now order.

### History

Past days are read-only. History lists them by week or month, and a past day compares
its counts with the previous saved day's.

## Data

Fifteen Postgres tables, under one `restaurant`. Comments in `db/schema.ts` explain the
columns; this section has the rules that reach across them.

| Group                     | Tables                                                     |
| ------------------------- | ---------------------------------------------------------- |
| Restaurant, set once      | `restaurant`, `dish`, `recipe`, `dish_component`           |
| Anticipated, each morning | `service_forecast`, `item_count`, `prep_list`, `prep_item` |
| Recorded, after service   | `service_record`, `dish_sale`                              |
| Order guide, set once     | `vendor`, `guide_item`                                     |
| Order, each day           | `inventory_count`, `count_line`, `order_line`              |

Seven tables carry `restaurant_id`; the rest reach it through their parent. The database
doesn't check that rows linked across tables, such as a guide item and its vendor, belong
to the same restaurant.

### Both tools

- **App and chef values come in pairs**, such as `batches_app` and `batches_chef`. A
  null chef value means not overridden, and "Reset to app" sets it back to null rather
  than copying the app's number.
- **No row means not counted, but the tools differ on what follows.** Prep treats an
  uncounted recipe as 0 on hand. The order tool leaves an uncounted item off the order
  list, and says how many were left off. On the sheet a blank line is not counted, while
  0, "—" or X means zero.
- **Null is not 0.** Bookings, reservations and walk-in averages are null until known.
- **The two tools' days differ.** Prep's tonight is the calendar date (`tonightsDate`).
  The order tool's day ends at 4am (`businessDate`), so a count at 1am belongs to the
  night before. Both use `TIME_ZONE` in `lib/time-zone.ts`, never the server's date,
  which in UTC changes in the afternoon.

### Nights and forecasts

- **A forecast and a record match on restaurant + date + service**, not a foreign key,
  because imported history has no forecast.
- **A past night's forecast stays as saved**, so it never absorbs its own result or a
  later change to the constants. `walk_ins_app` is saved before the weather adjustment,
  so the adjustment can follow the chef's weather edits.
- **(planned)** While a night is today or ahead, its saved covers and walk-ins also
  follow changes made outside Adjust.

### Recipes

- **Amounts are in the recipe's container**, such as a ⅓ pan 6". Servings per container
  come from the recipe's own batch, not the container's volume.
- **`prep_type` decides which amounts a recipe has** (the `recipe_kind` check). `par`
  means the minimum before service on a forecast recipe, and what to make back up to on
  a par recipe.
- **Only forecast recipes go on a dish.** The database can't enforce it without copying
  `prep_type` onto `dish_component`, so `saveComponent` and `switchRecipeType` do.

### Sales

- **The POS report is kept raw** in `service_report` and never edited. A chef's edit is
  simply a column that differs from it, so sales need no app and chef pair.
- **Walk-ins = covers − reservations**, and unknown while reservations are null.
- **A sales line finds its dish by POS name** among the dishes on the menu, trimmed and
  ignoring case; a name that matches none has a null `dish_id`. Once linked, a line
  keeps its dish through renames and re-imports, so a dish's history follows it.

### Orders

- **The count is the day:** one `inventory_count` per business date, with its order
  lines hanging off it.
- **A locked day is worked out, not stored** (`isLocked`). Nothing runs at 4am; Server
  Actions refuse writes to a day that has passed (`dayProblem`).
- **Lines copy the item's name and unit**, and order lines its vendor and par too, so
  editing or deleting a guide item never changes a past day. Deleting one sets
  `guide_item_id` to null on its lines.
- **One line per item per day**, on the count and on the order list. The two pair by
  name, ignoring case, so a write that renames one must rename the other with it.
  Counting an item the chef had already added to the order list updates its line. On the
  count, an item read again, or picked for a misread name, is summed into its line.
  Otherwise, adding an item a list already has, or renaming one onto another line's
  name, is refused. The exception is an item at par: picking it in the order list's Add
  item sets its line's amount.
- **Names are unique ignoring case**, and are trimmed before saving.
- **A vendor disappears with its last item.** One that still has items can't be deleted.
- **(planned)** Renaming a vendor updates today's order lines.

## Weather

`lib/weather.ts` reads Open-Meteo, which needs no key. It turns the restaurant's zip into
coordinates, then fetches tonight's forecast, or past nights' actual weather during a
sales import.

- **A night's weather is dinner's, 5pm to 9pm:** the worst condition and the mean
  temperature.
- **A failed fetch is never an error.** It leaves the weather empty for the chef to fill
  in. A later import of the same nights fills any still missing.
- **A saved condition is never refetched.** If none was saved, Today doesn't show a
  newly fetched one beside saved covers, since they were worked out without it. Adjust
  does use it, because saving there works covers out again.
- **Tonight's weather is cached** per zip and night, across server instances, and
  refreshed at most hourly. A miss throws inside the cache, so it isn't kept.
- **The license matters.** The data is CC BY 4.0, so the app credits Open-Meteo wherever
  it shows weather, and the free API is for non-commercial use only.
- **(planned)** Settings stores the zip's coordinates and time zone, replacing the
  lookup and `TIME_ZONE`.

## The demo

`seedDemo` in `db/demo.ts` loads the demo: recipes and dishes, past nights with sales and
forecasts, and an order guide with past counts and orders. `bun run db:seed` runs it.

Reset demo (`resetDemo` in `app/(tabs)/restaurant/settings/actions.ts`) empties every
table and reseeds, dated from today:

- **It's one transaction**, so a failed seed leaves the old demo in place and no visitor
  sees it half empty.
- **It runs at most every five minutes**, since the demo is public. Each reset recreates
  the restaurant, so the restaurant's `created_at` is the last reset's time.
- **Photos are deleted after it commits**, by the URLs the counts held. Listing the Blob
  store would spend a limited quota.
