import "server-only";
import { cache } from "react";
import { and, eq, lt, sql } from "drizzle-orm";
import { cacheLife, io } from "next/cache";
import { db } from "@/db";
import {
  dish,
  dishComponent,
  itemCount,
  prepList,
  recipe,
  restaurant,
  serviceForecast,
  serviceRecord,
} from "@/db/schema";
import { forecastCovers, walkInAverage } from "@/lib/covers";
import { TIME_ZONE, today } from "@/lib/time-zone";
import { tonightsWeather } from "@/lib/weather";

// Tonight's date, read once per request so the header and the cards agree
// across midnight. io() keeps the clock read out of the build's prerender.
export const tonightsDate = cache(async () => {
  await io();
  return today(TIME_ZONE);
});

// Every dinner the restaurant recorded before tonight, the nights the walk-in
// average and buildPrepList's dish forecast both read.
export function pastDinners(restaurantId: number, tonight: string) {
  return and(
    eq(serviceRecord.restaurantId, restaurantId),
    eq(serviceRecord.service, "dinner"),
    lt(serviceRecord.date, tonight),
  );
}

// The restaurant's dishes that are switched on, the only ones buildPrepList
// forecasts and Prep's Special tag reads.
export function activeDishes(restaurantId: number) {
  return and(eq(dish.restaurantId, restaurantId), eq(dish.active, true));
}

// The ids of the special recipes: those on an active dish whose active dishes
// are all specials. A recipe on no active dish, such as a par recipe, isn't
// special. Prep's Special tag and Restaurant's Recipes read it.
export async function specialRecipes(restaurantId: number) {
  const rows = await db
    .select({ recipeId: dishComponent.recipeId })
    .from(dishComponent)
    .innerJoin(
      dish,
      and(eq(dish.id, dishComponent.dishId), activeDishes(restaurantId)),
    )
    .groupBy(dishComponent.recipeId)
    .having(sql`bool_and(${dish.special})`);
  return new Set(rows.map((r) => r.recipeId));
}

// The restaurant the Restaurant sections read and write. The MVP runs one demo
// restaurant, the first, which getTonight also picks (by its own joined
// query). Null before there is one.
export async function demoRestaurant() {
  const [place] = await db
    .select({
      id: restaurant.id,
      name: restaurant.name,
      zip: restaurant.zip,
      seats: restaurant.seats,
      createdAt: restaurant.createdAt,
    })
    .from(restaurant)
    .orderBy(restaurant.id)
    .limit(1);
  return place ?? null;
}

// Whether the restaurant's prep list for tonight is built, for the order
// tool's switcher. Tonight is prep's calendar date (tonightsDate), not the
// order tool's 4am business date, so after midnight the two tools' statuses
// are for different days, each the day its own Today shows.
export async function prepListBuilt(restaurantId: number) {
  const date = await tonightsDate();
  const [built] = await db
    .select({ id: prepList.id })
    .from(prepList)
    .innerJoin(
      serviceForecast,
      eq(serviceForecast.id, prepList.serviceForecastId),
    )
    .where(
      and(
        eq(serviceForecast.restaurantId, restaurantId),
        eq(serviceForecast.date, date),
        eq(serviceForecast.service, "dinner"),
      ),
    )
    .limit(1);
  return built !== undefined;
}

export type Tonight = NonNullable<Awaited<ReturnType<typeof getTonight>>>;

// What Today, Adjust, Count and Prep read from the database for tonight.
// Adjust's saveTonight and Count's saveCount write it, and Prep's
// buildPrepList writes the prep list it points to. Tonight's service_forecast
// row, when one exists, holds what was last saved, and its values win over
// the app's live ones. The walk-in average fills walkInsApp here when it isn't
// saved; the weather is fetched later, by forecastTonight or appWeather. Null
// when there is no restaurant yet.
export async function getTonight() {
  const date = await tonightsDate();

  // The MVP runs one demo restaurant. Tonight's dinner row and its prep list
  // (at most one) come with it, their columns null when nothing is saved yet.
  const [place] = await db
    .select({
      restaurantId: restaurant.id,
      zip: restaurant.zip,
      createdAt: restaurant.createdAt,
      forecastId: serviceForecast.id,
      prepListId: prepList.id,
      booked: serviceForecast.booked,
      covers: serviceForecast.covers,
      walkInsApp: serviceForecast.walkInsApp,
      walkInsChef: serviceForecast.walkInsChef,
      tempApp: serviceForecast.tempApp,
      tempChef: serviceForecast.tempChef,
      conditionApp: serviceForecast.conditionApp,
      conditionChef: serviceForecast.conditionChef,
    })
    .from(restaurant)
    .leftJoin(
      serviceForecast,
      and(
        eq(serviceForecast.restaurantId, restaurant.id),
        eq(serviceForecast.date, date),
        eq(serviceForecast.service, "dinner"),
      ),
    )
    .leftJoin(prepList, eq(prepList.serviceForecastId, serviceForecast.id))
    .orderBy(restaurant.id)
    .limit(1);
  if (!place) return null;
  const { restaurantId, zip, createdAt, forecastId, prepListId, ...saved } =
    place;

  const [records, recipes] = await Promise.all([
    // One row per past dinner, read in full so the average stays
    // walkInAverage's. Skipped once walk_ins_app is saved; Adjust shows the
    // average beside the chef's walk-ins, so a chef value doesn't skip it.
    saved.walkInsApp !== null
      ? []
      : db
          .select({
            covers: serviceRecord.covers,
            reservations: serviceRecord.reservations,
          })
          .from(serviceRecord)
          .where(pastDinners(restaurantId, date)),
    // The active recipes, in the order they were made, each with tonight's
    // count in its container; amount is null when not counted. item_count's
    // key is (night, recipe), so the join adds at most one row per recipe.
    // Counts hang off tonight's row, and ids start at 1, so -1 matches none
    // before the row exists.
    db
      .select({
        id: recipe.id,
        name: recipe.name,
        prepType: recipe.prepType,
        container: recipe.container,
        containersPerBatch: recipe.containersPerBatch,
        servingsPerBatch: recipe.servingsPerBatch,
        par: recipe.par,
        minLevel: recipe.minLevel,
        prepMinutes: recipe.prepMinutes,
        amount: itemCount.amount,
      })
      .from(recipe)
      .leftJoin(
        itemCount,
        and(
          eq(itemCount.recipeId, recipe.id),
          eq(itemCount.serviceForecastId, forecastId ?? -1),
        ),
      )
      .where(
        and(eq(recipe.restaurantId, restaurantId), eq(recipe.active, true)),
      )
      .orderBy(recipe.id),
  ]);

  return {
    restaurantId,
    date,
    zip,
    // A reset recreates the restaurant, and the ids come back the same.
    createdAt,
    // Null until something saves tonight's row.
    forecastId,
    night: {
      ...saved,
      walkInsApp: saved.walkInsApp ?? walkInAverage(records),
      // The saved weather. Temperature and condition are separate columns, so
      // the chef's value wins for each on its own, then the saved app value.
      temp: saved.tempChef ?? saved.tempApp,
      condition: saved.conditionChef ?? saved.conditionApp,
    },
    recipes,
    // Null until the prep list is built.
    prepListId,
  };
}

// Tonight's weather for the zip, kept in the shared remote cache for an hour:
// Today renders per request, and on Vercel each request may land on a fresh
// instance. Keyed on the date, so each night starts a new entry. A miss throws
// rather than returning null, which would be kept for the hour like a result.
// In production Next logs the throw, after nightsWeather in lib/weather.ts has
// logged why.
async function cachedWeather(zip: string, date: string) {
  "use cache: remote";
  cacheLife("hours");
  const weather = await tonightsWeather(zip, date);
  if (!weather) throw new Error(`No weather for ${zip} on ${date}`);
  return weather;
}

// The app's own weather for tonight, shown beside the chef's on Adjust and
// saved by Adjust's saveTonight, or by Count's saveCount when it creates
// tonight's row. Each saved app value wins, and the weather is fetched only to
// fill one that isn't saved. Unlike forecastTonight, a fetched condition is
// used even once covers is saved, because saving Adjust works covers out again
// with it.
export async function appWeather({ zip, date, night }: Tonight) {
  const fetched =
    night.tempApp === null || night.conditionApp === null
      ? await cachedWeather(zip, date).catch(() => null)
      : null;
  return {
    temp: night.tempApp ?? fetched?.temp ?? null,
    condition: night.conditionApp ?? fetched?.condition ?? null,
  };
}

// Tonight's covers and weather as Today shows them. The weather is fetched
// only to fill what the saved row leaves unknown. A fetched condition is used
// only while covers is unsaved, since it changes the walk-ins, so the
// condition shown with saved covers is the one they were worked out with; the
// temperature doesn't affect covers, so a missing one is always fetched. The
// shown temperature is therefore null only when that fetch found nothing.
export async function forecastTonight({ zip, date, night }: Tonight) {
  const fetched =
    night.temp === null || (night.covers === null && night.condition === null)
      ? await cachedWeather(zip, date).catch(() => null)
      : null;
  const fetchedCondition =
    night.covers === null ? (fetched?.condition ?? null) : null;

  return {
    covers: forecastCovers({
      ...night,
      conditionApp: night.conditionApp ?? fetchedCondition,
    }),
    weather: {
      temp: night.temp ?? fetched?.temp ?? null,
      condition: night.condition ?? fetchedCondition,
      source:
        night.tempChef !== null || night.conditionChef !== null
          ? "Chef"
          : "Auto",
    },
  };
}
