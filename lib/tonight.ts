import "server-only";
import { cache } from "react";
import { and, count, eq, lt } from "drizzle-orm";
import { cacheLife, io } from "next/cache";
import { db } from "@/db";
import {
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

export type Tonight = NonNullable<Awaited<ReturnType<typeof getTonight>>>;

// What the Today screen reads from the database for tonight. Today saves
// nothing: tonight's service_forecast row, when one exists, holds what was
// last saved, and its values win over the app's live ones. The walk-in average
// fills walkInsApp here when it isn't saved; the weather is fetched later, by
// forecastTonight. Null when there is no restaurant yet.
export async function getTonight() {
  const date = await tonightsDate();

  // The MVP runs one demo restaurant. Tonight's dinner row and its prep list
  // (at most one) come with it, their columns null when nothing is saved yet.
  const [place] = await db
    .select({
      restaurantId: restaurant.id,
      zip: restaurant.zip,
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
  const { restaurantId, zip, forecastId, prepListId, ...saved } = place;

  const [records, [{ recipes, counted }]] = await Promise.all([
    // One row per past dinner, read in full so the average stays
    // walkInAverage's. Skipped once walk_ins_app or walk_ins_chef is saved,
    // since the average is then unused.
    saved.walkInsApp !== null || saved.walkInsChef !== null
      ? []
      : db
          .select({
            covers: serviceRecord.covers,
            reservations: serviceRecord.reservations,
          })
          .from(serviceRecord)
          .where(
            and(
              eq(serviceRecord.restaurantId, restaurantId),
              eq(serviceRecord.service, "dinner"),
              lt(serviceRecord.date, date),
            ),
          ),
    // The active recipes, and how many have a count tonight. item_count's key
    // is (night, recipe), so the join adds at most one row per recipe. Counts
    // hang off tonight's row, and ids start at 1, so -1 matches none before
    // the row exists.
    db
      .select({
        recipes: count(recipe.id),
        counted: count(itemCount.recipeId),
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
      ),
  ]);

  return {
    zip,
    night: {
      ...saved,
      walkInsApp: saved.walkInsApp ?? walkInAverage(records),
      // The saved weather. Temperature and condition are separate columns, so
      // the chef's value wins for each on its own, then the saved app value.
      temp: saved.tempChef ?? saved.tempApp,
      condition: saved.conditionChef ?? saved.conditionApp,
    },
    recipes,
    counted,
    prepListBuilt: prepListId !== null,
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

// Tonight's covers and weather as Today shows them. The weather is fetched
// only to fill what the saved row leaves unknown. A fetched condition is used
// only while covers is unsaved, since it changes the walk-ins, so the
// condition shown with saved covers is the one they were worked out with; the
// temperature doesn't affect covers, so a missing one is always fetched. The
// shown temperature is therefore null only when that fetch found nothing.
export async function forecastTonight({ zip, night }: Tonight) {
  const fetched =
    night.temp === null || (night.covers === null && night.condition === null)
      ? await cachedWeather(zip, await tonightsDate()).catch(() => null)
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
