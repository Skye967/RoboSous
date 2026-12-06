"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { eq, gt, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { lockSeed, seedDemo } from "@/db/demo";
import { inventoryCount, restaurant } from "@/db/schema";
import { drop } from "@/app/order/count/count";
import { demoRestaurant } from "@/lib/tonight";
import {
  FAILED,
  INVALID,
  NO_RESTAURANT,
  RESET_FAILED,
  type Result,
  hasFields,
} from "../shared";

// lib/weather.ts matches the zip exactly against the geocoder's postcodes,
// so it is kept in plain 5-digit form. restaurant_seats checks only
// seats >= 0, so the cap is held here. restaurant-form.tsx's MAX_NAME,
// MAX_SEATS and the fields' checks mirror these bounds.
const inputSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    zip: z
      .string()
      .trim()
      .regex(/^\d{5}$/)
      .optional(),
    seats: z.int().min(0).max(999).optional(),
  })
  .refine(hasFields);

type SaveRestaurantInput = z.input<typeof inputSchema>;

// Saves what the chef changed on the restaurant, and only that. Null when
// saved.
export async function saveRestaurant(
  input: SaveRestaurantInput,
): Promise<Result> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return INVALID;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    await db
      .update(restaurant)
      .set(parsed.data)
      .where(eq(restaurant.id, place.id));
  } catch (error) {
    console.error("Saving the restaurant failed:", error);
    return FAILED;
  }

  revalidatePath("/restaurant/settings");
  // Today and Adjust fetch tonight's weather by the zip. Once tonight's
  // service_forecast row holds its weather, that saved weather still wins, so
  // a new zip shows from the next night.
  if (parsed.data.zip !== undefined) {
    revalidatePath("/");
    revalidatePath("/adjust");
  }
  return null;
}

const JUST_RESET = {
  error: "The demo was just reset. Try again in a few minutes.",
};

// Puts the demo back as db:seed loads it, dated from today, for everyone:
// it empties every table and reseeds in one transaction, so a visitor never
// sees it half-empty and a failed seed leaves the old demo in place. Every
// table hangs off restaurant by a foreign key, so truncating it with cascade
// empties them all, and restart identity gives the reseed the ids a fresh
// seed has. The action is public, so a reset within five minutes of the
// restaurant's created_at (every reset recreates the restaurant) is refused,
// and the screen refreshed, as someone else has just reset it. The photos the
// cleared counts held are deleted from Blob after the commit, by their urls:
// listing the store would count against the Hobby plan's Blob operations,
// and a delete is free. Null when reset.
export async function resetDemo(): Promise<Result> {
  let photos: string[] | null;
  try {
    photos = await db.transaction(async (tx) => {
      await lockSeed(tx);
      const [recent] = await tx
        .select({ id: restaurant.id })
        .from(restaurant)
        .where(gt(restaurant.createdAt, sql`now() - interval '5 minutes'`))
        .limit(1);
      if (recent) return null;
      const counts = await tx
        .select({ photos: inventoryCount.photos })
        .from(inventoryCount);
      await tx.execute(sql`truncate ${restaurant} restart identity cascade`);
      await seedDemo(tx);
      return counts.flatMap((count) => count.photos);
    });
  } catch (error) {
    console.error("Resetting the demo failed:", error);
    return RESET_FAILED;
  }

  revalidatePath("/", "layout");
  if (!photos) return JUST_RESET;
  if (photos.length > 0) after(() => drop(photos));
  return null;
}
