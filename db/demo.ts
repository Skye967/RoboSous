import { and, eq, sql } from "drizzle-orm";
import { businessDate } from "../lib/business-date";
import { SHOW_RATE, savedCovers, walkInAverage } from "../lib/covers";
import { orderAmount } from "../lib/order";
import type { Report } from "../lib/sales";
import { TIME_ZONE, today } from "../lib/time-zone";
import type { Transaction } from "./connect";
import {
  countLine,
  dish,
  dishComponent,
  dishSale,
  guideItem,
  inventoryCount,
  orderLine,
  recipe,
  restaurant,
  serviceForecast,
  serviceRecord,
  vendor,
  weatherConditionEnum,
} from "./schema";

// The demo bistro and its order guide and history, loaded by db/seed.ts and
// by Settings' resetDemo. This module opens no connection, so both the Bun
// script and the app can load it.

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

type GuideRow = {
  name: string;
  unit: "case" | "lb" | "each" | "bunch" | "bag" | "jar" | "jug";
  par: number | null;
};

// The order guide as the chef's count sheet lists it, in blocks of one section
// and vendor: sections in walking order, items in written order. The guide
// itself has no sections; count lines take theirs, and their position, from
// here.
const SHEET = [
  {
    section: "Walk-in",
    vendor: "Hilltop Dairy",
    items: [
      { name: "Heavy cream", unit: "case", par: 2 },
      { name: "Butter, unsalted", unit: "case", par: 2 },
      { name: "Parmesan", unit: "lb", par: null },
      { name: "Whole milk", unit: "case", par: 1 },
      { name: "Large eggs", unit: "case", par: 2 },
      { name: "Burrata", unit: "each", par: 12 },
      { name: "Gruyère", unit: "lb", par: 5 },
      { name: "Crème fraîche", unit: "jar", par: 4 },
      { name: "Buttermilk", unit: "jug", par: 2 },
      { name: "Mascarpone", unit: "jar", par: 2 },
      { name: "Greek yogurt", unit: "jar", par: null },
    ],
  },
  {
    section: "Walk-in",
    vendor: "Valley Produce",
    items: [
      { name: "Yellow onions", unit: "case", par: 4 },
      { name: "Romaine hearts", unit: "case", par: 3 },
      { name: "Lemons", unit: "case", par: 1 },
      { name: "Italian parsley", unit: "bunch", par: 12 },
      { name: "Thyme", unit: "bunch", par: 6 },
      { name: "Rosemary", unit: "bunch", par: 4 },
      { name: "Chives", unit: "bunch", par: 6 },
      { name: "Kale", unit: "bunch", par: 10 },
      { name: "Arugula", unit: "case", par: 1 },
      { name: "Frisée", unit: "case", par: null },
      { name: "Red onions", unit: "case", par: 1 },
      { name: "Garlic, peeled", unit: "jar", par: 2 },
      { name: "Carrots", unit: "case", par: 1 },
      { name: "Celery", unit: "case", par: 1 },
      { name: "Leeks", unit: "case", par: 1 },
      { name: "Fennel", unit: "case", par: 1 },
      { name: "Russet potatoes", unit: "case", par: 3 },
      { name: "Cremini mushrooms", unit: "case", par: 2 },
      { name: "Brussels sprouts", unit: "case", par: 1 },
      { name: "Cherry tomatoes", unit: "case", par: 2 },
      { name: "Limes", unit: "case", par: 1 },
      { name: "Ginger", unit: "lb", par: 2 },
    ],
  },
  {
    section: "Meat reach-in",
    vendor: "Coastal Meat & Fish",
    items: [
      { name: "Chicken thighs", unit: "case", par: 4 },
      { name: "Short rib", unit: "lb", par: 30 },
      { name: "Salmon sides", unit: "each", par: 6 },
      { name: "Whole chickens", unit: "each", par: 14 },
      { name: "Duck legs", unit: "each", par: 12 },
      { name: "Hanger steak", unit: "lb", par: 25 },
      { name: "Ground beef", unit: "lb", par: 20 },
      { name: "Pork belly", unit: "lb", par: 10 },
      { name: "Bacon", unit: "case", par: 1 },
      { name: "Prosciutto", unit: "lb", par: 2 },
      { name: "Chicken bones", unit: "lb", par: 20 },
      { name: "Halibut", unit: "lb", par: 8 },
      { name: "Mussels", unit: "lb", par: null },
      { name: "Shrimp", unit: "case", par: 1 },
    ],
  },
  {
    section: "Dry storage",
    vendor: "Broadline Foods",
    items: [
      { name: "AP flour", unit: "bag", par: 2 },
      { name: "Canola oil", unit: "jug", par: 3 },
      { name: "Kosher salt", unit: "case", par: 1 },
      { name: "Rice", unit: "bag", par: 1 },
      { name: "Panko", unit: "case", par: 1 },
      { name: "Polenta", unit: "bag", par: 1 },
      { name: "Sugar", unit: "bag", par: 1 },
      { name: "Cornstarch", unit: "bag", par: 1 },
      { name: "Rigatoni", unit: "case", par: 1 },
      { name: "Olive oil", unit: "jug", par: 2 },
      { name: "Red wine vinegar", unit: "jug", par: 1 },
      { name: "Sherry vinegar", unit: "jug", par: 1 },
      { name: "Cooking wine", unit: "jug", par: 2 },
      { name: "Soy sauce", unit: "jug", par: 1 },
      { name: "Maple syrup", unit: "jug", par: 1 },
      { name: "Honey", unit: "jar", par: 1 },
      { name: "Canned tomatoes", unit: "case", par: 2 },
      { name: "Tomato paste", unit: "case", par: 1 },
      { name: "Chicken base", unit: "jar", par: 2 },
      { name: "Anchovies", unit: "jar", par: 2 },
      { name: "Dried cherries", unit: "lb", par: 2 },
      { name: "Black peppercorns", unit: "jar", par: 2 },
      { name: "Chili flakes", unit: "jar", par: 1 },
      { name: "Paper towels", unit: "case", par: 2 },
      { name: "Quart deli containers", unit: "case", par: 1 },
      { name: "Plastic wrap", unit: "each", par: 2 },
      { name: "Foil", unit: "each", par: 2 },
      { name: "Nitrile gloves", unit: "case", par: 2 },
      { name: "Sanitizer", unit: "jug", par: 2 },
      { name: "Dish soap", unit: "jug", par: null },
      { name: "Trash bags", unit: "case", par: null },
    ],
  },
  {
    section: "Line",
    vendor: "Broadline Foods",
    items: [
      { name: "Fryer oil", unit: "jug", par: 6 },
      { name: "Frozen fries", unit: "case", par: 6 },
      { name: "Burger buns", unit: "case", par: 4 },
      { name: "Mayonnaise", unit: "jug", par: 2 },
      { name: "Dijon mustard", unit: "jar", par: 2 },
      { name: "Capers", unit: "jar", par: 1 },
    ],
  },
] satisfies {
  section: string;
  vendor: string;
  items: GuideRow[];
}[];

export const GUIDE = SHEET.flatMap(({ section, vendor, items }) =>
  items.map((item) => ({ ...item, section, vendor })),
);
export const VENDORS = [...new Set(GUIDE.map((item) => item.vendor))];
const ORDER_DAYS = 49;
// The chance an item is filled in on a night's sheet. Most lines stay blank:
// the chef counts what moves, not the whole guide every night.
const COUNT_CHANCE = 0.3;
// Units counted whole; the rest are counted to the quarter.
const WHOLE_UNITS = new Set<GuideRow["unit"]>(["each", "bunch", "lb"]);

// The n days before date (yyyy-mm-dd), as UTC midnights so toISOString() and
// getUTCDay() read the calendar date.
function daysBefore(date: string, n: number): Date[] {
  const [year, month, day] = date.split("-").map(Number);
  return Array.from(
    { length: n },
    (_, i) => new Date(Date.UTC(year, month - 1, day - n + i)),
  );
}

type DemoData = ReturnType<typeof demoData>;

// The seed's nights, forecasts and order days, dated from now. mulberry32
// with a fixed seed, made fresh each call, so every run draws the same
// sequence; only the dates follow the day it runs, and the nights' covers and
// sales follow their weekdays. Everything is drawn here, whichever parts
// seedDemo loads, so the sequence doesn't depend on which parts run.
function demoData() {
  let state = 0x5eed;
  function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const between = (low: number, high: number) => low + random() * (high - low);

  // The nights end yesterday in TIME_ZONE: tonight hasn't been served, so it
  // has no service_record yet. They are fixed when seeded, so they age from
  // then.
  const nights = daysBefore(today(TIME_ZONE), NIGHTS).map((date) => {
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

  // The order history ends the business day before the one it runs in,
  // leaving that day open to count. Like the nights, the days are fixed when
  // seeded and age from then.
  const orderDays = daysBefore(
    businessDate(new Date(), TIME_ZONE),
    ORDER_DAYS,
  ).map((date) => {
    const lines = GUIDE.flatMap((item, position) => {
      if (random() >= COUNT_CHANCE) return [];
      const raw =
        item.par === null ? between(1, 6) : item.par * between(0.15, 1.1);
      const quantity = WHOLE_UNITS.has(item.unit)
        ? Math.max(1, Math.round(raw))
        : Math.max(0.25, Math.round(raw * 4) / 4);
      return [{ item, position, quantity }];
    });
    return { date: date.toISOString().slice(0, 10), lines };
  });

  return { nights, forecasts, orderDays };
}

const SEED_LOCK = 8_051_402;

// Taken by every transaction that seeds, before it reads what is there, so
// two at once run one after the other: two seeds would both find no
// restaurant or no order data, and two resets would both pass the cooldown.
// A transaction holding it can take it again.
export async function lockSeed(tx: Transaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(${SEED_LOCK})`);
}

// Loads the demo into what tx finds empty. Each part skips rather than
// resets: the bistro when a restaurant exists, and the order guide and
// history when the restaurant has a vendor or a submitted count. The database
// is shared with production, so a second db:seed must not replace a chef's
// edits; resetDemo empties every table first, so here it loads both. Returns
// which parts it loaded, and the data it drew.
export async function seedDemo(tx: Transaction) {
  await lockSeed(tx);
  const data = demoData();
  // The restaurant the app reads, as getTonight in lib/tonight.ts picks it.
  const [existing] = await tx
    .select({ id: restaurant.id })
    .from(restaurant)
    .orderBy(restaurant.id)
    .limit(1);
  const restaurantId = existing?.id ?? (await seedBistro(tx, data));
  // A restaurant just made has neither.
  let hasOrders = false;
  if (existing) {
    const [someVendor] = await tx
      .select({ id: vendor.id })
      .from(vendor)
      .where(eq(vendor.restaurantId, restaurantId))
      .limit(1);
    // A draft isn't order data: Take inventory starts one with its first
    // page, before or without the guide.
    const [someCount] = await tx
      .select({ id: inventoryCount.id })
      .from(inventoryCount)
      .where(
        and(
          eq(inventoryCount.restaurantId, restaurantId),
          eq(inventoryCount.status, "submitted"),
        ),
      )
      .limit(1);
    hasOrders = someVendor !== undefined || someCount !== undefined;
  }
  if (!hasOrders) await seedOrders(tx, restaurantId, data);
  return { bistro: !existing, orders: !hasOrders, data };
}

async function seedBistro(tx: Transaction, { nights, forecasts }: DemoData) {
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
  return restaurantId;
}

async function seedOrders(
  tx: Transaction,
  restaurantId: number,
  { orderDays }: DemoData,
) {
  const vendorIds = new Map(
    (
      await tx
        .insert(vendor)
        .values(VENDORS.map((name) => ({ restaurantId, name })))
        .returning({ id: vendor.id, name: vendor.name })
    ).map((v) => [v.name, v.id]),
  );

  const itemIds = new Map(
    (
      await tx
        .insert(guideItem)
        .values(
          GUIDE.map((item) => ({
            restaurantId,
            vendorId: vendorIds.get(item.vendor)!,
            name: item.name,
            unit: item.unit,
            par: item.par,
          })),
        )
        .returning({ id: guideItem.id, name: guideItem.name })
    ).map((g) => [g.name, g.id]),
  );

  const countIds = new Map(
    (
      await tx
        .insert(inventoryCount)
        .values(
          orderDays.map((d) => ({
            restaurantId,
            businessDate: d.date,
            status: "submitted" as const,
          })),
        )
        .returning({
          id: inventoryCount.id,
          businessDate: inventoryCount.businessDate,
        })
    ).map((c) => [c.businessDate, c.id]),
  );

  const lines = orderDays.flatMap((d) =>
    d.lines.map((line) => ({
      ...line,
      shared: {
        inventoryCountId: countIds.get(d.date)!,
        guideItemId: itemIds.get(line.item.name)!,
        name: line.item.name,
        unit: line.item.unit,
      },
    })),
  );

  await tx.insert(countLine).values(
    lines.map((l) => ({
      ...l.shared,
      quantity: l.quantity,
      section: l.item.section,
      position: l.position,
    })),
  );

  // Every counted item gets a line, an item at or above par too with an
  // amount of 0. On a no-par line counted under 3 the chef has set an amount,
  // saved with the count it was set against; the rest are blank.
  await tx.insert(orderLine).values(
    lines.map((l) => {
      const { par } = l.item;
      const chefSet = par === null && l.quantity < 3;
      return {
        ...l.shared,
        vendorName: l.item.vendor,
        par,
        amountApp: orderAmount(par, l.quantity),
        amountChef: chefSet ? 2 : null,
        countAtEdit: chefSet ? l.quantity : null,
      };
    }),
  );
}
