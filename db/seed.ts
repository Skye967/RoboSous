import { sql } from "drizzle-orm";
import { SHOW_RATE, savedCovers, walkInAverage } from "../lib/covers";
import type { Report } from "../lib/sales";
import { TIME_ZONE, today } from "../lib/time-zone";
import { db } from "./direct";
import {
  dish,
  dishComponent,
  dishSale,
  recipe,
  restaurant,
  serviceForecast,
  serviceRecord,
  weatherConditionEnum,
} from "./schema";

const RECIPES = [
  {
    name: "Braised short rib",
    prepType: "forecast",
    container: "each",
    containersPerBatch: 24,
    servingsPerBatch: 24,
    par: 24,
    prepMinutes: 240,
  },
  {
    name: "Caramelized onions",
    prepType: "forecast",
    container: "quart_deli",
    containersPerBatch: 2,
    servingsPerBatch: 32,
    prepMinutes: 60,
  },
  {
    name: "Polenta",
    prepType: "forecast",
    container: "third_pan_6in",
    containersPerBatch: 3,
    servingsPerBatch: 36,
    prepMinutes: 45,
  },
  {
    name: "Roasted greens",
    prepType: "forecast",
    container: "third_pan_6in",
    containersPerBatch: 2,
    servingsPerBatch: 30,
    prepMinutes: 25,
  },
  {
    name: "Chicken jus",
    prepType: "forecast",
    container: "quart_deli",
    containersPerBatch: 2,
    servingsPerBatch: 32,
    prepMinutes: 30,
  },
  {
    name: "Cherry jus",
    prepType: "forecast",
    container: "quart_deli",
    containersPerBatch: 1,
    servingsPerBatch: 16,
    prepMinutes: 40,
  },
  {
    name: "Garlic aioli",
    prepType: "par",
    container: "quart_deli",
    containersPerBatch: 2,
    par: 4,
    minLevel: 2,
    prepMinutes: 20,
  },
  {
    name: "House hot sauce",
    prepType: "par",
    container: "quart_deli",
    containersPerBatch: 2,
    par: 4,
    minLevel: 1,
    prepMinutes: 30,
  },
  {
    name: "Caesar dressing",
    prepType: "par",
    container: "squeeze_bottle",
    containersPerBatch: 3,
    par: 4,
    prepMinutes: 15,
  },
  {
    name: "Herb oil",
    prepType: "par",
    container: "squeeze_bottle",
    containersPerBatch: 1,
    par: 2,
    prepMinutes: 15,
  },
] as const satisfies readonly Omit<
  typeof recipe.$inferInsert,
  "restaurantId"
>[];

type RecipeName = (typeof RECIPES)[number]["name"];

// sold is a typical Friday at FRIDAY_COVERS; other nights scale it by their
// covers. components are recipe names and servings per plate.
const DISHES = [
  {
    name: "Bistro burger",
    posName: "BURGER BISTRO",
    sold: 44,
    components: { "Caramelized onions": 1 },
  },
  {
    name: "Short rib",
    posName: "SHORT RIB",
    sold: 41,
    components: { "Braised short rib": 1, Polenta: 1 },
  },
  {
    name: "Steak frites",
    posName: "STEAK FRITES",
    sold: 34,
    components: { "Roasted greens": 1 },
  },
  { name: "Fries & aioli", posName: "FRIES AIOLI", sold: 33, components: {} },
  {
    name: "Half chicken",
    posName: "1/2 CHICKEN",
    sold: 27,
    components: { Polenta: 1, "Roasted greens": 1, "Chicken jus": 1 },
  },
  { name: "Caesar salad", posName: "CAESAR", sold: 25, components: {} },
  {
    name: "Seared salmon",
    posName: "SALMON",
    sold: 22,
    components: { "Roasted greens": 1 },
  },
  { name: "Burrata", posName: "BURRATA", sold: 18, components: {} },
  {
    name: "Duck confit",
    posName: "SPECIAL DUCK",
    sold: 9,
    special: true,
    estimate: 12,
    components: { Polenta: 1, "Cherry jus": 1 },
  },
] satisfies {
  name: string;
  posName: string;
  sold: number;
  special?: boolean;
  estimate?: number;
  components: Partial<Record<RecipeName, number>>;
}[];

const FRIDAY_COVERS = 207;
// Typical covers by getUTCDay(), Sunday first.
const WEEKDAY_COVERS = [160, 142, 151, 163, 178, FRIDAY_COVERS, 215];
const NIGHTS = 42;

// mulberry32 with a fixed seed, so every run draws the same weather and
// variation; only the dates follow the day it runs.
let state = 0x5eed;
function random() {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (low: number, high: number) => low + random() * (high - low);

// The nights end yesterday in TIME_ZONE: tonight hasn't been served, so it has
// no service_record yet. They are fixed when seeded, so they age from then.
const [year, month, day] = today(TIME_ZONE).split("-").map(Number);
const nights = Array.from({ length: NIGHTS }, (_, i) => {
  // A UTC midnight, so toISOString() and getUTCDay() read the calendar date.
  const date = new Date(Date.UTC(year, month - 1, day - NIGHTS + i));
  const roll = random();
  const condition: (typeof weatherConditionEnum.enumValues)[number] =
    roll < 0.6
      ? "clear"
      : roll < 0.83
        ? "cloudy"
        : roll < 0.97
          ? "rain"
          : "storm";
  const usual = Math.round(
    WEEKDAY_COVERS[date.getUTCDay()] * between(0.95, 1.05),
  );
  // Every night has reservations, so every night has a walk-in figure. Rain
  // and storm nights have 10 fewer walk-ins, so the history shows a weather
  // effect.
  const reservations = Math.round(usual * between(0.62, 0.68));
  const bad = condition === "rain" || condition === "storm";
  const covers = usual - (bad ? 10 : 0);
  const items = DISHES.map((d) => ({
    posName: d.posName,
    qty: Math.round(((d.sold * covers) / FRIDAY_COVERS) * between(0.9, 1.1)),
  }));
  return {
    date: date.toISOString().slice(0, 10),
    // 17:00 UTC the next day: 9 or 10am in TIME_ZONE.
    importedAt: new Date(date.getTime() + 41 * 3600_000).toISOString(),
    covers,
    reservations,
    temp: Math.round(between(50, 68)),
    condition,
    items,
  };
});

// What the app would have saved each morning, from the nights before it, as
// Adjust saves it: booked from the reservations at about SHOW_RATE, the
// forecast weather as the night's, nothing overridden. The first night has
// no walk-in history, so no covers forecast, and gets no row.
const forecasts = nights.slice(1).map((n, i) => {
  const values = {
    booked: Math.round((n.reservations / SHOW_RATE) * between(0.97, 1.03)),
    walkInsApp: walkInAverage(nights.slice(0, i + 1)),
    walkInsChef: null,
    tempApp: n.temp,
    tempChef: null,
    conditionApp: n.condition,
    conditionChef: null,
  };
  return {
    date: n.date,
    ...values,
    covers: savedCovers(values),
  };
});

const SEED_LOCK = 8_051_402;

// Skips rather than resets when a restaurant exists: the database is shared
// with production, so a second run must not replace a chef's edits.
const seeded = await db.transaction(async (tx) => {
  // Two runs at once would both find no restaurant; the lock makes the second
  // wait for the first to commit.
  await tx.execute(sql`select pg_advisory_xact_lock(${SEED_LOCK})`);
  if ((await tx.select({ id: restaurant.id }).from(restaurant).limit(1)).length)
    return false;

  const [{ id: restaurantId }] = await tx
    .insert(restaurant)
    .values({ name: "Demo Bistro", zip: "97214", seats: 122 })
    .returning({ id: restaurant.id });

  const recipeIds = new Map(
    (
      await tx
        .insert(recipe)
        .values(RECIPES.map((r) => ({ ...r, restaurantId })))
        .returning({ id: recipe.id, name: recipe.name })
    ).map((r) => [r.name, r.id]),
  );

  const dishIds = new Map(
    (
      await tx
        .insert(dish)
        .values(
          DISHES.map((d) => ({
            restaurantId,
            name: d.name,
            posName: d.posName,
            special: d.special,
            estimate: d.estimate ?? 10,
          })),
        )
        .returning({ id: dish.id, posName: dish.posName })
    ).map((d) => [d.posName, d.id]),
  );

  await tx.insert(dishComponent).values(
    DISHES.flatMap((d) =>
      Object.entries(d.components).map(([recipeName, servings]) => ({
        dishId: dishIds.get(d.posName)!,
        recipeId: recipeIds.get(recipeName)!,
        servings,
      })),
    ),
  );

  const recordIds = new Map(
    (
      await tx
        .insert(serviceRecord)
        .values(
          nights.map((n) => ({
            restaurantId,
            date: n.date,
            // The shape the Sales import stores (Report in lib/sales.ts), as
            // if the night came in as a CSV the next morning.
            serviceReport: {
              file: "demo-sales.csv",
              importedAt: n.importedAt,
              rows: n.items.map((item) => ({
                Date: n.date,
                Item: item.posName,
                Qty: String(item.qty),
                Covers: String(n.covers),
                Reservations: String(n.reservations),
              })),
            } satisfies Report,
            covers: n.covers,
            reservations: n.reservations,
            temp: n.temp,
            condition: n.condition,
          })),
        )
        .returning({ id: serviceRecord.id, date: serviceRecord.date })
    ).map((r) => [r.date, r.id]),
  );

  await tx
    .insert(serviceForecast)
    .values(forecasts.map((f) => ({ restaurantId, ...f })));

  await tx.insert(dishSale).values(
    nights.flatMap((n) =>
      n.items.map((item) => ({
        serviceRecordId: recordIds.get(n.date)!,
        dishId: dishIds.get(item.posName)!,
        posName: item.posName,
        qty: item.qty,
      })),
    ),
  );
  return true;
});

console.log(
  seeded
    ? `Seeded Demo Bistro with ${NIGHTS} nights, ${nights[0].date} to ${nights.at(-1)!.date}.`
    : "A restaurant already exists; nothing seeded.",
);
await db.$client.end();
