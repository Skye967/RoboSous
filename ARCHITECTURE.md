# Architecture

How RoboSous fits together. Sections marked **(planned)** describe structure that
doesn't exist in the code yet; each is rewritten to match the code when it lands. An
inline (planned) marks the rest of its bullet or paragraph.

## Today

A Next.js 16 App Router app with two tools: prep, which forecasts tonight's covers and
what to prep, and order, which turns the nightly inventory count into an order list.
`app/layout.tsx` loads the fonts and sets the viewport. Prep's tabs and the order tool
each have a folder and a layout that renders `TabBar` from
`components/tab-bar.tsx`, which picks the tool's tabs by its `tool` prop.

The order tool lives in `app/order`: Today (`/order`), Count (`/order/count`), Order
(`/order/list`) and Guide (`/order/guide`), with History (`/order/history`) opened
from Today's Past days card, and each saved day's past day (`/order/history/[date]`)
from History. Today follows the business day: its
checklist shows where tonight's count and order list are, with Edit back to the
count's review once the count is submitted, and its main button leads to Count before
then and to the order list after. It also shows the order guide's size and the last
submitted day's totals (the day found by `lastSavedDate` in
`app/order/count/count.ts`). The switcher at the top of each tool's Today
(`components/tool-switcher.tsx`) opens a sheet linking to both tools, each with its
status for today, read by `switcherStatus` in `app/order/today.ts`: whether prep's
prep list is built (`prepListBuilt` in `lib/tonight.ts`, on prep's calendar date) and
whether tonight's count is submitted.

Guide lists the order guide by vendor with a search, read through `demoRestaurant`.
Add item (`/order/guide/new`) and Edit item (`/order/guide/[id]`) share one form,
saved with Save item through the `saveGuideItem` Server Action and deleted, after the
chef confirms, through `deleteGuideItem`, both in `app/order/guide/actions.ts`. A
save steps back to Guide; a delete redirects there, replacing the deleted item's page
in history. The vendor is picked or typed new, and found by name ignoring case.
Import (`/order/guide/import`) takes a CSV, a PDF or a photo of the order guide. A CSV
is read in the browser, and the chef confirms which column is the name, vendor, unit
and par. A PDF or photo, made ready by `prepare` in `app/order/page-file.ts` as on
Take inventory, is sent to the `readGuide` Server Action, which reads it through the
Claude API (`readGuidePage` in `app/order/guide/read.ts`) and drops it, storing
nothing; the `maxDuration` of `app/order/layout.tsx` gives it time for the model, and
a read that runs past it is stopped first and the chef told so. The model
reads each row's vendor from its column, the vendor heading it is under, or a guide's
one supplier named in its title. The phone turns the rows into guide items
(`guidePageItems` in `lib/guide-import.ts`): a row with no vendor takes the one
another row of its name gives, else the guide's, while a new item with neither stops
the import; a row that fails another check, such as one with no unit or no name, is
left out and listed on the review; and a name read twice keeps its first imported row.
Either way the chef then reviews the new, updated and unchanged items
(`import-review.tsx`) and can leave a new item out. Saving calls
`importGuide`, which merges the items again against the saved guide, so pars already
in the guide stay as they are. Guide, Import and `importGuide` read the guide
through `guideItems` in `app/order/guide/guide.ts`.
`TabBar` reads the selected segment inside `<Suspense>`, since a dynamic segment such
as `[id]` isn't known until the request.

Count opens Take inventory (`app/order/count/take-inventory.tsx`): the chef
photographs or uploads the count sheet a page at a time, and each page saves as it's
picked. The phone redraws a photo as a JPEG at most 2400px on its long side
(`prepare` in `app/order/page-file.ts`), so it fits the Server Action body limit in
`next.config.ts`; a PDF goes as it is, up to `MAX_PAGE_BYTES` in `lib/order.ts`. `addPage` and `retakePage` in
`app/order/count/actions.ts` store the page in the private Vercel Blob store and keep
its blob url in today's `inventory_count.photos`, in page order, starting today's
count as a draft with the first page; `removePage` takes a page's url out and deletes
its blob. Each page has an id made on the phone and is stored under it, so a page sent
again after a lost reply isn't added twice. A page that doesn't save because the
connection or server failed, or that has no reply within a minute, stays on the screen
with Retry, along with any picked after it, so pages save in the sheet's order; they
are lost if the app reloads. A page picked on a screen left open past 4am waits the same
way, and Retry adds it to the new day's count. One refused for good, as on a full
count, is dropped with its message, and a failed retake keeps the old page. The photos
are served only through `app/order/count/photo/route.ts`, which reads a url from the
store only if one of the restaurant's counts holds it. The screen and the actions read
the day's count through `dayCount` in `app/order/count/count.ts`.

Read my sheet, once every page is saved, calls `readSheet` and shows Reading your sheet
(`app/order/count/read-sheet.tsx`) until it's done. A read still running when the chef
leaves shows again on return, as does Couldn't read, until Retake photo or Continue
anyway; a read that finishes meanwhile doesn't open the review. `readSheet` reads only
the pages not read yet, those missing from the count's `read_photos`: once some are,
Count offers Review inventory, also off until every page is saved, and Read my sheet
reads the pages added since. It loads each from Blob with `loadPage`, then sends them
all to the Claude API at once through `readPage`, both in `app/order/count/read.ts`; a
page is a photo or a PDF of one or more sheet pages. `readPage` and the guide import
share the API call, `readFile` in `app/order/claude.ts`. `claude-opus-5-5` returns its
rows as structured output: section, name, unit and the handwritten quantity read as
best it can, or that a page can't be read. The `maxDuration` of `app/order/layout.tsx`,
which covers every order screen a read may be posted from, gives the action time for
the model, and a read that runs past it fails with Try again. The key is
`ANTHROPIC_API_KEY`, used only on the server. `mergePages` and `matchCountRows` turn
the pages into one line per counted item, matched to the guide by name, and
`mergeIntoCount` sums each into the draft count's `count_line` for that item, or adds
it after the last line, so the chef's edits and added items stay. Every page a read
tries goes in `read_photos`, one that couldn't be read too, as the chef may add its
items by hand, so a page isn't read again until the sheet starts over. A submitted
count is refused, and so is a read whose day ended or whose pages were retaken or
removed while it ran. Retaking or removing a page that was read clears the lines and
`read_photos`, the chef's edits included, so the sheet is read again from the start,
and the page's sheet says so first when the count has lines; retaking or removing one
not read yet leaves them. A submitted count's pages can't be added, retaken or removed.
A page whose photo is missing from the store is named for the chef to retake or remove.
A page that couldn't be read leaves its items out and shows Couldn't read page N, a PDF
the API refuses and a page with nothing counted on it included, with Retake photo (or
Upload a file, for a PDF) back to Take inventory or Continue anyway; any other Blob,
network or API failure fails the whole read with Try again. Otherwise the chef goes to
Review inventory (`/order/count/review`).

Review inventory (`app/order/count/review`) lists the lines through `dayLines` in
`count.ts`, in a band per heading in the order each first appears, and the lines the
chef added with no heading in an Added by you band after them (`sheetBands` in
`lib/order.ts`). Its Server Actions are
in `app/order/count/actions.ts` and run through `onCount` in `count.ts`, which locks
the day's count; `onDraft` also refuses once it's submitted, and `onReview`, for the
counts and Add item, doesn't. Tapping a line opens its steppers and ¼ ½ ¾ partials,
which save the line's whole quantity on each tap (`saveQuantity`) and mark the line
changed by the chef (`changed_by_chef`). View sheet shows the photos full screen. Add
page goes back to Take inventory. Add item (`addLine`) adds a guide item the count
doesn't have, with its count. A name not in the guide opens a sheet with Add to order
guide (`addToGuide`, which renames the line to the name the chef gives and adds the
item), Pick item (`pickItem`, which sums the line into the item's line when the count
has one) and Remove (`removeLine`). Add to order guide writes the item through
`writeGuideItem` in `app/order/guide/write.ts`, which the guide's own actions use too.
Submit inventory, off while a page isn't read yet or a new name is left, waits for the
counts saving ahead of it and stops if one failed, then calls `submitCount`, which
marks the count submitted and inserts the order lines `buildOrderList` makes from it,
then opens the order list. The review is read-only while that runs. Once submitted,
Count opens it in place of Take inventory, and its counts and Add item still save:
`followCount` then gives the line's order line the app's amount for the new count,
keeping the chef's values, and `addLine` adds one for an item newly counted. Pages,
and a name not in the guide (left by deleting its item), can't change after submit.
While a draft has pages not read into its lines, the review says so.

The order list (`app/order/list`) shows "No order list yet" until today's count
is submitted. Then it reads the day's order lines through `orderLines` in `count.ts`,
recalculates their app amounts against the count with `recalcOrderList`, which also
marks a chef amount set against another count, and groups them under their vendors
with `vendorBands`. Its Server Actions, in `app/order/list/actions.ts`, run through
`onCount` and refuse until the count is submitted: `saveAmount` sets the chef's amount
and `count_at_edit`, or clears both for Reset to app; `changeVendor` sets the day's
vendor; `addItem` adds a guide item that isn't counted or listed, and `addOneOff` an
item not in the guide under the vendor it is added from, each with the chef's amount.
Add item also offers lines at par, and picking one sets its chef amount
(`saveAmount`). None of them change the order guide.

History (`app/order/history`) lists the days of a week (the 7-day block, counted
back from today, that holds `?at=`, today's by default) or, with `?by=month`, a
calendar month, newest first. `period` in `lib/history.ts` gives the period's
bounds and the periods either side; the page shows its days from the period's
end, or today, back to its start or the first saved day (with no saved day,
today alone, and only in today's period), and ‹ stops at the period holding the first saved day. A saved
day is one with a submitted count; its totals are the rows `dayOrder` in
`lib/order.ts` counts, as Today's Past days card's are. A day from the first saved day on with no submitted
count is shown closed, and today in progress. `?vendor=` names one of the guide's
vendors (`guideVendors` in `lib/order.ts`), in any case, and keeps only the saved days that order from
it; a name not in the guide is ignored. A saved day's row opens its past day, keeping
`?by=` and `?vendor=`. The ‹ › links, the vendor pills, the history links and the
day's order summary History and the past day share are in
`app/order/history/links.tsx`.

The past day (`app/order/history/[date]`) is a saved day, read-only; a date that
isn't one, including today, is not found. ‹ › step to the saved days either side
(`lastSavedDate`, `nextSavedDate`), so they skip closed days, and its back link
returns to History's period holding the day (`?at=`), in its week or month view
(`?by=`) and keeping `?vendor=`. Its order list, open, shows the rows
History counts for the day (`dayOrder`), and `?vendor=` keeps one vendor's, saying
when it was last ordered from if the day has none, found by running `dayOrder` over
the vendor's lines of the days before. Its inventory, collapsed, is banded as Review
inventory's (`sheetBands`), each line with its change from its line in the previous
saved day's count (`lastCounts`): the one of the same guide item, or else the one of
the same name ignoring case, unless the two are linked to different items; a count in
another unit is shown as it was. The inventory's comparison and Last ordered stream
in their own Suspense, after the order list.

The prep tool's Restaurant tab lives in `app/(tabs)/restaurant`, under the prep tab
bar, which lights Restaurant on all of its sections. Its layout puts the sections,
Sales, Dishes, Recipes and Settings (`restaurant-links.tsx`), as pills above the
screen: sharing the row on a phone, each its own width from `md`. `/restaurant`
opens Sales. Dishes, Recipes and Settings lay their screens out with `pane` from
`app/(tabs)/restaurant/shared.ts`, their text fields use `TextField`
(`app/(tabs)/restaurant/text-field.tsx`), saved on blur or Enter when they changed, and
their on/off rows `Toggle` (`app/(tabs)/restaurant/toggle.tsx`). Dishes and Recipes list
their items above the picked one's form, on a tablet as on a phone, the form taking the
full width (`ItemList`, `app/(tabs)/restaurant/item-list.tsx`). The list starts closed,
one bar naming the picked item; tapping it opens every item, and picking one, or adding
one, closes it on that item's form. Its "+ New" (`NewItem`,
`app/(tabs)/restaurant/new-item.tsx`), on the bar and alone there while nothing is made,
adds one with the Server Action it is given and opens it. `/restaurant`, `/sales`,
and `/setup` with its Dishes, Recipes and Restaurant pages forward through `redirects`
in `next.config.ts`, keeping the query.

Dishes (`/restaurant/dishes`) shows the dish picked with `?dish=<id>`,
else the first. "+ New" adds one with `createDish`, named "New dish", or the next free
"New dish N", since a POS name can't be empty and is unique among dishes on the menu.
The name and POS name save as text fields; On the menu, Special, a special's nightly
estimate and the recipes on the plate save per tap, as on Count, through `saveDish`,
`saveComponent` and `removeComponent` in `app/(tabs)/restaurant/dishes/actions.ts`. A POS name, or
switching a dish back on, that `dish_pos_name` refuses gets its own message. Under the
POS name, a chip finds the last recorded night's line by that name and says how many
sold when it is linked to this dish, whose sales the forecast reads; a line linked to no
dish, or to another, says it isn't linked. With no line by that name, a line linked to
the dish under another name shows its count and that name, flagging the mismatch. Sales
revalidates Dishes for it. Add a recipe lists the active forecast recipes, each at one
serving per plate, stepping by halves. Taking a special off the menu offers to switch
off its active recipes no other dish on the menu uses, with `switchOffRecipes` in
`app/(tabs)/restaurant/recipes/actions.ts`, and switching it back on switches its plate's recipes
back on in the same save. Dish saves revalidate both Restaurant lists, Prep, whose Special
tag reads the dishes, and Sales, which names each line's dish; recipes switched back on
revalidate Today and Count too.

Recipes (`/restaurant/recipes`) shows the recipe picked with `?recipe=<id>`, else the
first, and adds one with `createRecipe`. The name saves like any text field;
the container, the numbers and In use save per tap, as on Count, through `saveRecipe`,
which saves only the fields sent and leaves which amounts a type allows to the
`recipe_kind` and `recipe_amounts` checks. Moving to or from Each starts the container
numbers again. Any container change also deletes the recipe's count for tonight, in the
same transaction. Switching between forecast and par asks first, then `switchRecipeType`
starts the new type's amounts (par keeps a forecast minimum, else twice the batch;
forecast starts at 12 servings per container, one per piece in Each) and, switching to
par, deletes the recipe's dish components in the same transaction. The container and
amounts can't be tapped while it saves. Every recipe save revalidates Today, Count and
Prep, which read the active recipes, and Restaurant's Dishes. Settings
(`/restaurant/settings`) edits the restaurant's name, zip and seats, read through
`demoRestaurant`. Name and zip save as text fields, seats per tap, each with the
`saveRestaurant` Server Action beside it, which saves only the fields sent and keeps the
zip in plain 5-digit form. A zip change revalidates Today and Adjust, whose weather is
fetched by it; once tonight's row holds its weather, that saved weather keeps winning,
so a new zip shows from the next night. Breakfast and Lunch show as Coming soon; dinner
is the only service. Settings' Reset demo asks first, as the demo is public and the
reset is for everyone, then `resetDemo` puts the demo back as a fresh seed has it, dated
from today. One transaction takes the seed's lock, refuses a reset within five minutes
of the restaurant's `created_at` (every reset recreates the restaurant), reads every
count's photo urls, empties every table with `truncate restaurant restart identity
cascade` (each table hangs off `restaurant` by a foreign key) and reseeds through
`seedDemo`; a failed seed rolls back to the old demo. After the commit, or a refusal,
it revalidates every screen, and after the commit it deletes the cleared photos from
Blob by url, without listing the store.

The prep tool's screens Today (`/`), Count, Prep and Restaurant sit in the
`app/(tabs)` route group, whose layout adds the prep tab bar. Today shows tonight's
covers, weather and morning checklist, and links to Adjust (`/adjust`, in the same
group, with Today lit in the tab bar), where the chef edits tonight's bookings,
walk-ins and weather and saves them with the `saveTonight` Server Action beside it.
Count (`/count`) lists the active recipes, read with tonight by `getTonight` in
`lib/tonight.ts`, each with a stepper in its container and ¼, ½ and ¾ partials for
every container but `each`. Each tap shows the new count at once and saves that
recipe's whole amount to `item_count` with the `saveCount` Server Action beside it,
which revalidates `/count`, `/` and `/prep`. A failed save puts the card back to its saved
count and shows an error on it until it is tapped again. The "Build prep list"
button says how many recipes are uncounted, and reads "Update prep list" once the
list exists. Tapped, it runs `buildPrepList` (in `app/(tabs)/prep/actions.ts`)
after any counts still saving, shows a loader, and opens Prep when all of them
finish, unless a save or the build fails (so its error is seen) or the chef leaves
Count first. Today's checklist counts from the same recipe rows. Its button goes
to Count until the list is built, or to Adjust once everything is counted but
tonight's `covers` isn't saved, since the build needs it.
Prep (`/prep`) shows tonight's list from `getTonight`'s active recipes and the
`prep_item` rows: longest `prep_minutes` first, each with on hand and the batches
to make with what they fill, and a Special tag when every active dish using the
recipe is a special. A line the app made 0 batches for, with no chef batches and
no note, sits under "Covered", which shows neither; a chef value of 0 or a note
keeps it in the list. The chef's batches, note and done check save per line with
`savePrepItem`, sending only what changed so another device's save keeps the
rest, shown at once and put back with an error if the save fails, as on Count.
Stepping onto the app's number clears the chef's, except at 0, and "Reset to
app" clears any chef value, moving an app-0 line with no note to Covered.
`savePrepItem` finds
the line through tonight's dinner row in one query rather than through
`getTonight`. On hand and the covers in the header are read live, so when
tonight's row, a count, an active recipe or a dish (any change to its recipes in
Dishes included) was saved after the list was last built (comparing
`updated_at` in Postgres against the time the build started reading), or an
active recipe has no line, Prep says so and sends the chef to Count to update
it, or first to Adjust when tonight's covers aren't set. Any save that starts
after the build does counts, even one that changes nothing. Counts are in the
recipe's container, so changing it in Restaurant's Recipes clears the recipe's count for tonight:
Count asks for it again, and the list shows out of date. Before a list
exists, Prep sends the chef to Count to build it, or first to Adjust when
tonight's covers aren't set. Once the list exists, Prep's "Print prep sheet"
button opens the browser's print dialog; in print, the screen hides and a
letter-size sheet of the same lines shows instead (`PrintSheet` in
`app/(tabs)/prep/prep-list.tsx`, with `@page` in `app/globals.css`), stamped with
the time printing started and marked when the list is out of date. On Count, a
build that fails after the chef has left shows no message on return; the next tap
shows it if the cause remains.
Sales (`/restaurant/sales`) shows one recorded night, the latest unless `?night=yyyy-mm-dd`
picks another, with arrows to the recorded nights either side. Its Import CSV
sends the picked file, up to 900 KB, to the `importSales` Server Action beside
it, which reads it; when the file would replace numbers the chef changed on its
nights, the action writes nothing and the screen asks "Replace your edits?",
sending it again only on Replace. After an import, Sales opens the latest night
the file held; the import's message and an open warning clear when the chef
leaves Sales or moves to another night. The night's reservations (which also step
by 10), walk-ins (which step covers) and each dish line's sold count save per tap with `saveSale`, shown at once and put back
with an error if the save fails, as on Count. A number that differs from the
POS's shows Edited, the POS's number and "Reset to POS"; reservations the chef
entered where the POS had none can be cleared back to none. A dish line whose POS
name matched no dish shows the POS name, flagged as not matched. Under the
covers, Forecast accuracy compares each night's saved `service_forecast.covers`
with its recorded covers, worked out by `accuracyRanges` in `lib/accuracy.ts`:
the 7 nights, 6 weeks (from Monday) or 6 months up to the shown night that
hold a night with both, each bar the mean of its nights, with the bar of the
period holding the shown night drawn solid when it has one, and the shown
night's own accuracy when it has both.
The app installs to a phone home screen from `app/manifest.ts`, with no service worker.
`app/icon.svg` is the browser icon; `scripts/icons.ts` renders it to the two PNGs in
`public/` that the manifest lists, and to `app/apple-icon.png`, the iOS home-screen
icon. The design tokens (colors, radius, fonts) are CSS variables in `app/globals.css`.
shadcn/ui components are in `components/ui`. Drizzle is set up for Neon Postgres: the
schema is `db/schema.ts`, drizzle-kit generates migrations from it into `drizzle/`
(configured in `drizzle.config.ts`), and `db/migrate.ts` applies them; both it and
`db/seed.ts`, which loads the demo bistro and its order guide and history, connect
through `db/direct.ts`, on the unpooled URL. The seed's data and `seedDemo`, which
loads it, are in `db/demo.ts`, which opens no connection: `db/seed.ts` and Settings'
`resetDemo`, on the app's pooled connection, both call it. All the tables are in
`db/schema.ts`, and their migrations in `drizzle/`.
The app connects through `db/index.ts`, on Neon's pooled `DATABASE_URL`, and imports
`server-only`. `lib/tonight.ts` reads tonight for prep Today, Adjust, Count and Prep,
and whether its prep list is built for the tool switcher;
`app/(tabs)/error.tsx` stands in for a tab's screen that fails to load;
`app/(tabs)/restaurant/error.tsx` shows it under the Restaurant pills and
`app/order/error.tsx` under the order tool's tab bar. The
restaurant's time zone is `TIME_ZONE` in `lib/time-zone.ts`: it sets tonight's date
(`tonightsDate` in `lib/tonight.ts`) for prep Today, Adjust, Count and Prep and the
prep status on the tool switcher, the clock times `clockTime` in
`app/(tabs)/shared.tsx` shows (Prep's print time and order Today's submit time), and
the date `saveTonight`, `saveCount`, `buildPrepList` and `savePrepItem` check against,
and the business date `saveGuideItem` and `importGuide` find today's lines by, and
the seed uses it. The covers forecast and the prep calculation are plain functions in
`lib/covers.ts` and `lib/prep.ts`, the sales import in `lib/sales.ts` and the guide
import in `lib/guide-import.ts`, both reading CSV through `lib/csv.ts`, the
forecast accuracy in `lib/accuracy.ts`, the order tool's business date and
lock in `lib/business-date.ts`, its order amounts in `lib/order.ts`, and its sheet
and guide merging in `lib/order-merge.ts`, and the order history's periods in
`lib/history.ts`, each tested beside it. The seed's order
history ends the business day before `businessDate`'s. `lib/weather.ts` fetches a
night's weather from Open-Meteo, also tested beside it with the network stubbed.
`uniqueViolation` in `lib/db-errors.ts` names the unique index a failed write broke,
so the order guide's and Restaurant Dishes' Server Actions can tell a taken name from a
failed save.

## Shape of the app

One Next.js app holds two tools, prep and order. They share one design and the rules
below for reading and saving data, and their data sits in one database.

The prep tool serves three things: phone screens for the daily routine (Today,
Adjust, Count, Prep), a printable prep sheet, and the Restaurant tab (Sales, Dishes,
Recipes and Settings), laid out for phone and tablet, with data flowing like this:

```
POS CSV ─┐                      ┌─ Today / Adjust   (covers forecast)
Weather ─┼─▶ Postgres (Neon) ──▶├─ Count            (on-hand by container)
Chef     ┘     via Drizzle      └─ Prep / Print     (batches to make)
```

Sales come in from the POS CSV, parsed by `parseSalesCsv` in `lib/sales.ts`: one
file holds one or many nights, one row per item line, with columns found by header
ignoring case: `date` (yyyy-mm-dd or m/d/yyyy), `item`, `qty`, `covers` (repeated on
each row of a night) and optional `reservations`. Other columns are kept in the raw
report. A file with any bad row is refused whole, naming the row as a
spreadsheet numbers it. A row with more or fewer cells than the header is read
as it is, and blank rows are skipped. The Restaurant sections read and write the first
restaurant, through `demoRestaurant` in `lib/tonight.ts`.

The order tool's Count, Order and Guide screens turn a photo of the paper inventory
count into an order list grouped by vendor.

Rules both tools follow:

- **Logic is plain functions** with no I/O: plain data in, plain data out, each tested
  beside it. Prep's forecast is `lib/covers.ts` and `lib/prep.ts`: prep Today calls
  `lib/covers.ts`, and so do Adjust's form, for its live totals, and its Server
  Action; `buildPrepList` calls the rest, and the prep list `batchesToMake`. The order
  math is `lib/order.ts`: `orderAmount` is the app's amount for one item,
  `buildOrderList` builds a new list from a submitted count, and `recalcOrderList`
  recalculates the saved lines after the count is edited. The seed and
  `writeGuideItem`, for `saveGuideItem`, `importGuide` and `addToGuide`, use
  `orderAmount`, and Review inventory's `submitCount` calls `buildOrderList`; the
  order list page calls `recalcOrderList` and `vendorBands`, and order Today, History
  and the past day count a day's order with `dayOrder`, which runs them; Review
  inventory and the past day band a count with `sheetBands`; the past day pairs it
  with the previous count through `lastCounts`; and order Today, History, the past
  day, Review inventory and Guide list the guide's vendors with `guideVendors`. Merging the sheet's lines
  and the imported guide is `lib/order-merge.ts`: `mergePages` turns the sheet's pages
  into one line per item, `matchCountRows` pairs them with guide items by name,
  `mergeIntoCount` sums them into the lines a count already has, and `mergeOrderGuide`
  sorts an imported guide into new, updated and unchanged items; the Guide import and
  `importGuide` call `mergeOrderGuide`, and Count's `readSheet` calls the other three.
- **Reads happen in Server Components and never write.** A read that needs the clock
  or the database calls `io()` first and sits inside `<Suspense>`, so the build
  prerenders only the shell around it. A `"use cache"` function is the exception: it
  keeps what it reads with its result, and is called only after a read that awaited
  `io()`. Writes happen in Server Actions, and each validates its input with zod
  before touching the database.
- (planned) **The database is the only state.** There is no client-side store beyond
  form state.

## Data

Fifteen Postgres tables: ten for prep in three groups, five for order in two. The
restaurant is the umbrella; only the seven tables directly under it carry
`restaurant_id`. A night's recipes and dishes belong to the night's restaurant, a
guide item's vendor to the guide item's restaurant, and a count or order line's guide
item to the count's restaurant; the database doesn't enforce any of these.

| Group                     | Tables                                                     |
| ------------------------- | ---------------------------------------------------------- |
| Restaurant, set once      | `restaurant`, `dish`, `recipe`, `dish_component`           |
| Anticipated, each morning | `service_forecast`, `item_count`, `prep_list`, `prep_item` |
| Recorded, after service   | `service_record`, `dish_sale`                              |
| Order guide, set once     | `vendor`, `guide_item`                                     |
| Order, each day           | `inventory_count`, `count_line`, `order_line`              |

Invariants the code relies on:

- **A forecast and a record for the same night match on restaurant + date + service**,
  each unique per table, not a foreign key, because imported history has no forecast.
- **App and chef values come in pairs on the forecast side** (`walk_ins_app` /
  `walk_ins_chef`, `batches_app` / `batches_chef`, …). A null chef column means not
  overridden. "Reset to app" sets it back to null rather than copying the app value.
  Adjust saves the chef's temperature and condition only where they differ from the
  app's, so an Auto value the chef leaves alone stays Auto.
- **The order list pairs too**: `order_line.amount_app` / `amount_chef`, and
  `vendor_name` / `vendor_name_chef`. `amount_app` is null when the item has no par
  or wasn't counted; a check enforces the first. `count_at_edit` is the count when the
  chef last set `amount_chef`, null when the item wasn't counted, and set only while
  `amount_chef` is, which a check enforces. `vendor_name` is the guide's vendor and
  follows guide edits; `vendor_name_chef` is the chef's Change vendor for that day and
  wins over them. Reset to app sets `amount_chef` and `count_at_edit` back to
  null and leaves the vendor; changing the vendor back saves `vendor_name_chef` as
  null. When the count has since changed, the line shows "Count changed · app now
  says N".
- **`walk_ins_app` is the average over all past nights with a walk-in figure, rounded,
  before the weather adjustment**, so the adjustment follows the chef's weather edits;
  `walk_ins_chef`, when set, replaces the adjusted number. It is null when no past night
  has a walk-in figure yet; null is not 0.
- **`service_forecast.covers` is the forecast as last saved**, rounded, so a past
  night's forecast doesn't change with the constants. It stays null until bookings and
  a walk-in number are set, which the `service_forecast_covers` check enforces.
  Each Adjust save recalculates it from the values saved with it. (planned) While the
  night is today or ahead, it and `walk_ins_app` are also recalculated and saved
  whenever a value they are calculated from changes elsewhere; once the night has
  passed, neither changes.
- **`booked` is null until the chef enters the night's bookings**; null is not 0.
- **Counts, pars and prep amounts are in the recipe's container** (e.g. ⅓ pan 6", qt
  deli). Servings per container = `servings_per_batch` ÷ `containers_per_batch`.
- **A recipe's `prep_type` decides which amounts it has**, enforced by the
  `recipe_kind` check. A forecast recipe has `servings_per_batch`, and its optional
  `par` is the minimum before service. A par recipe has no servings; `par` is what it
  is made back up to, and the optional `min_level` is "prep when below".
- **Dish components use forecast recipes only.** The database doesn't enforce it:
  a composite foreign key would need `prep_type` copied onto `dish_component`, so
  writing a component and switching a recipe with components to `par` both have to
  check it. `switchRecipeType` deletes the recipe's components when it switches to
  `par`, and `saveComponent` writes one only for a forecast recipe, holding a share
  lock on it until the write commits.
- **No `item_count` row means not counted.** The prep math treats it as 0 on hand.
  Count shows it as "—"; a count of 0 is a row.
- **No `count_line` row means not counted**, and unlike prep it is not 0. A blank
  line on the sheet doesn't become a row: `mergePages` drops it, and `readSheet`
  saves what it returns. The order list counts it in the not-counted note
  and leaves it off unless the chef adds it by hand.
- **`prep_item.forecast_amount` and `batches_app` are stored**, not recalculated on
  read. They are saved when the list is built, so the batches don't shift under the
  cooks during the day, and change only when the list is built again from Count,
  which leaves `batches_chef`, `note` and `done` as they were. Building needs
  tonight's saved `covers`, so bookings come first.
- **The raw POS report is kept as `jsonb`**, and anything the forecast reads is a real
  column. The app does not edit the report. It holds the file name, when it was
  imported and the night's rows as the file had them (`Report` in `lib/sales.ts`;
  the seed writes the same shape). The POS's numbers are worked out from those rows
  whenever needed (`readReport`), so a chef's edit is a column that differs from
  them, and no POS/chef column pairs are stored. A report in another shape reads as
  having no POS numbers: nothing shows as edited and a re-import doesn't warn.
- **Walk-ins = `covers` − `reservations`** on `service_record`. `reservations` is null
  until the chef enters it when the POS reports only total covers. Such a night has no
  walk-in figure.
- **`dish_sale` is unique per night + POS name.** A null `dish_id` means the POS name
  matched no dish; `pos_name` keeps the line. A POS name is unique among a restaurant's
  active dishes, ignoring case, and checks reject one that is empty or has whitespace
  at either end. The import trims POS names, sums a file's lines that repeat one
  ignoring case, and matches them to active dishes ignoring case; a re-import keeps
  the `dish_id` of a POS name already on that night, ignoring case. Saving a dish's
  POS name in Restaurant's Dishes, or switching it back on, links that name's lines with no
  `dish_id` on every night, as the import would. A linked line keeps its dish after
  the dish's POS name changes, so its history carries over; a dish that later takes
  the old name gets only lines no dish has.
- **A re-import replaces only what the POS provides**: the raw report, `covers`, the
  night's `dish_sale` lines, and `reservations` only when the export has them. It
  fills `temp` and `condition` only where they are null. It warns first when it
  would change a chef's edit (a number that differs from the stored report's, or
  reservations entered where it had none) to something else; reservations count
  only when the new export has them. It refuses a night whose new
  covers would fall below reservations it keeps.
- **A recipe or dish a night references can't be deleted**: those foreign keys have no
  ON DELETE action. Restaurant's Dishes and Recipes switch a recipe or dish off with `active` instead.
- **A guide item can be deleted; past days keep it.** `count_line` copies the item's
  name and unit, and `order_line` also its vendor's name and par, so a past day keeps
  them after the item is edited or deleted; their `guide_item_id` is set null on
  delete, after which a line looks like a one-off. A day not yet locked follows the
  fields edited on its items: `saveGuideItem`, `importGuide` and `addToGuide`, through
  `writeGuideItem`, update today's count and order lines for the item, those
  linked to it or, unlinked, with its name, and recalculates `amount_app` from the
  new par. Adding an item links today's unlinked lines with its name. A rename
  onto the name of one of today's unlinked lines is refused. (planned) A vendor
  rename updates that day's vendor names, the chef's included, that equal the old
  name ignoring case.
- **A vendor with guide items can't be deleted**: that foreign key has no ON DELETE
  action. A vendor is removed when its last guide item moves or is deleted.
- **Order names are unique ignoring case**: vendors and guide items per restaurant,
  count and order lines per count, and a guide item has at most one line of each kind
  per count. Checks reject a name, unit, vendor name or section that is empty or has
  whitespace at either end. `lib/order-merge.ts` trims the sheet's and the guide
  import's names, units and vendor names, turns a blank section into null, and
  matches names ignoring case; the guide import and the sheet reading save what it
  returns.
- **Every submitted count line has a guide item** until that item is deleted.
  Reading the sheet saves a name not in the guide as a draft line with no guide
  item, and a unit of "each" if none was written; review fixes it to the right item,
  adds it to the guide, or removes it, and `submitCount` refuses a count with such a
  line left. The order list's Add item can also add a one-off for that day with no
  guide item, with a unit the chef picks, under the vendor it is added from.
- **An order line pairs with its count line by name.** When a guide item's name
  changes, `saveGuideItem` renames both in the same write. Review changes a count
  line's name or guide item only on a draft, before the day has order lines. After
  that its counts can still change and Add item still adds, and the order lines
  follow in place (`followCount`), so the chef's values and the lines the chef added
  (`added_by_chef`) stay. A day has one order line per item, so a write that would add
  or rename a line onto one the day already has merges the two, keeping the existing
  line's chef values; a guide item rename onto such a name is refused instead.
- **One `inventory_count` per restaurant per business date**, and the day's count and
  order lines hang off it. The business day ends at 4am restaurant time, so between
  midnight and 4am it is still the day before, unlike prep's tonight. `businessDate`
  in `lib/business-date.ts` works it out in a given time zone, and `isLocked` whether
  a day's business date has passed, so the lock is worked out rather than stored.
  The order tool passes them `TIME_ZONE`. The count's and the order list's Server
  Actions refuse writes to a locked day (`dayProblem` in `app/order/count/count.ts`).

## Forecast rules

- **Covers** = bookings (`booked`) × show rate + walk-ins, where walk-ins are the
  average over all past nights with a walk-in figure, less a fixed amount in rain or
  storm, floored at 0; the chef's walk-ins, when set, replace that number. Each line of
  the forecast comes with a one-line reason. The show rate and the rain/storm adjustment
  are the constants `SHOW_RATE` and `BAD_WEATHER_WALK_INS` in `lib/covers.ts` until
  there is enough history to measure them. `showRate()` measures the show rate over
  nights with both bookings and reservations; the forecast doesn't use it yet.
- **Dishes forecast** = tonight's covers × the dish's mix: its sales ÷ covers over every
  night from its first sale on, leaving out nights with no covers and any sales on them,
  so a dish added partway through isn't diluted by the nights before it. Nights it sold
  none after that count. Until its first sale a special uses its `estimate`, a nightly
  count not scaled by covers, and a regular dish forecasts 0. `buildPrepList` passes
  the active dishes and every past night.
- **Forecast recipes:** need = dishes forecast × servings per plate, and in containers
  = servings ÷ servings per container. With a minimum before service, the target is the
  higher of need and minimum. Shortfall = target − on hand.
- **Par recipes** (condiments): below "prep when below", or with no minimum set, make
  back up to par. Their use never reaches the POS, so dish sales don't drive them.
- **Batches:** batches are made whole or half, so a shortfall rounds up to the next
  half batch (1.2 makes 1½), and no shortfall makes none. The chef's batches, when set,
  replace the app's and step in halves too. The dish, recipe and batch rules are in `lib/prep.ts`.

## Weather

`lib/weather.ts` calls Open-Meteo, which needs no key. The zip goes to Open-Meteo's
geocoder, which gives the coordinates and time zone of the place the zip is in; then
the coordinates go to the forecast API for tonight (`tonightsWeather`) or the archive
for past nights (`actualWeather`), in °F and the zip's local time.

- **A night's weather is its dinner hours, 5pm to 9pm local:** the worst condition in
  those hours and their mean temperature, rounded to whole °F. WMO codes map to
  clear, cloudy (including fog), rain (drizzle, rain and snow) and storm
  (thunderstorms).
- **A failed fetch gives no weather, never an error.** A timeout (for the whole
  call: 5s for tonight, 15s for an import's past nights), an error response, an
  unexpected body, or a zip the geocoder doesn't place is logged and returns null or
  an empty map. The weather column then stays null and the chef enters it by hand.
  Some real zips aren't in the geocoder, and a zip that isn't the plain 5-digit form
  doesn't match.
- **Dates are local, not the server's:** in UTC the date turns over at 4pm on the
  West Coast and during dinner on the East. `tonightsWeather` fetches the night it is
  given, in the zip's own hours. `actualWeather` fetches only nights before today in
  the zip's time zone, because the archive fills today's later hours with forecast
  values and rejects future dates; it skips malformed dates too. The
  archive's most recent days are model analysis that Open-Meteo may revise.
- Settings saves the zip in plain 5-digit form. (planned) It also stores the geocoder's
  coordinates and time zone on `restaurant`; the weather functions then take those
  instead of the zip, and prep Today reads its time zone from there rather than
  `TIME_ZONE`.
- **Prep Today saves nothing, and tonight's saved `service_forecast` wins.** Each
  value Today and Adjust show is the chef's when set, then the saved app value; the
  app's live numbers fill only what isn't saved yet: `walkInAverage` over the nights
  before tonight, and `tonightsWeather` for tonight. Today shows saved `covers` as
  saved; Adjust works covers out from what is on screen. On Today (`forecastTonight`
  in `lib/tonight.ts`) a fetched condition is used only while `covers` is unsaved,
  because it changes the walk-ins, so saved covers keep the condition they were worked
  out with even if the forecast has since changed. Adjust (`appWeather`) shows and
  saves a fetched condition even once `covers` is saved, because its save works
  `covers` out again. A missing temperature is always fetched, since it doesn't affect
  covers. The card shows whatever part it has, and says the weather couldn't load only
  when it has neither. The fetched weather is kept per zip and night in the shared
  remote cache (`"use cache: remote"`, since on Vercel each request may land on a
  fresh instance) for an hour. A lookup that finds nothing throws rather than
  returning null, so the miss isn't kept for the hour like a result. The fetch sits
  inside its own `<Suspense>`, so only the forecast cards wait on it. The morning
  checklist reads only what is saved.
- Adjust's `saveTonight` upserts tonight's `service_forecast` with `walk_ins_app` as
  `getTonight` gives it (saved, else `walkInAverage`), `temp_app` and
  `condition_app` as the page showed them unless one is already saved, and `covers`
  from `savedCovers` in `lib/covers.ts` (the forecast as if no covers were saved),
  which the seed also uses for the forecasts it saves. It refuses a page rendered for
  another date. A failed save, or a request that never reaches the server, leaves the
  form and its edits on screen with an error. After a save it revalidates `/`, `/prep` and `/restaurant/sales`,
  so a Today, Prep or Sales already visited isn't shown stale, and the form steps back to the Today that
  opened it (found through the browser's Navigation API), or replaces Adjust with
  Today when Adjust wasn't opened from Today, that Today is from an earlier page
  load, or the browser has no Navigation API. If the chef has left Adjust by the
  time the save returns, the form shows no error and doesn't step back.
- Count's `saveCount`, when tonight has no `service_forecast` row yet, creates it
  before writing the `item_count`: `walk_ins_app` as `getTonight` gives it
  (`walkInAverage`), and `temp_app` and `condition_app` from `appWeather`, both null
  when the fetch fails. `covers` stays null, since a new row has no `booked`. Today's
  "saved wins" rule depends on every first write saving these. Like `saveTonight`, it
  refuses a page rendered for another date.
- The import fills `service_record.temp` and `condition` from
  `actualWeather`, only where they are null, so a recent night keeps its first
  values even if Open-Meteo later revises them. Nights left without weather, by an
  outage or a timeout, are refilled from `actualWeather` on a later import of
  them, as is a night imported on its own date, since the archive is fetched
  only for nights before today. While
  parsing, it rejects rows dated after today or implausibly old, so the chef sees
  them: `actualWeather` fetches one range from the earliest night to the latest, so
  one bad old date (before 1940, where the archive starts) fails the whole fetch.
- **Open-Meteo's data is CC BY 4.0**: wherever the app shows weather, it shows
  "Weather data by Open-Meteo.com" with a link. The free API is for non-commercial use.
