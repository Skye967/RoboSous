"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { restaurant } from "@/db/schema";
import { demoRestaurant } from "@/lib/tonight";
import {
  FAILED,
  INVALID,
  NO_RESTAURANT,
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
