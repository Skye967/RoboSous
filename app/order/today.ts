import "server-only";
import { cache } from "react";
import { io } from "next/cache";
import type { Status } from "@/components/tool-switcher";
import { db } from "@/db";
import { businessDate } from "@/lib/business-date";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant, prepListBuilt } from "@/lib/tonight";
import { dayCount } from "./count/count";

// Today's business date, read once per request so order Today's header, the
// switcher and the cards agree across 4am. io() keeps the clock read out of
// the build's prerender.
export const businessToday = cache(async () => {
  await io();
  return businessDate(new Date(), TIME_ZONE);
});

// The restaurant, and its count for the date, read once per request for the
// switcher and order Today's cards.
export const restaurant = cache(async () => {
  await io();
  return demoRestaurant();
});
export const todaysCount = cache(async (restaurantId: number, date: string) => {
  const [count] = await dayCount(db, restaurantId, date);
  return count;
});

// The statuses both Todays pass, unawaited, to the switcher, so it shows at
// once. If they can't be read, the status lines are left out and the error
// logged, not shown. businessToday stays outside the try: its io() rejects
// when a prerender ends, which isn't a failed read.
export async function switcherStatus(): Promise<Status> {
  const date = await businessToday();
  try {
    const place = await restaurant();
    if (!place) return null;
    const [prepBuilt, count] = await Promise.all([
      prepListBuilt(place.id),
      todaysCount(place.id, date),
    ]);
    return { prepBuilt, submitted: count?.status === "submitted" };
  } catch (error) {
    console.error("Reading the switcher's statuses failed:", error);
    return null;
  }
}
