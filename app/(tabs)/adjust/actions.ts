"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { serviceForecast, weatherConditionEnum } from "@/db/schema";
import { forecastCovers } from "@/lib/covers";
import { getTonight } from "@/lib/tonight";

// Counts stay within service_forecast_counts and well inside Postgres's
// integer; temperatures within a plausible °F range.
const count = z.int().min(0).max(9999).nullable();
const temp = z.int().min(-60).max(140).nullable();
const condition = z.enum(weatherConditionEnum.enumValues).nullable();

const inputSchema = z.object({
  date: z.iso.date(),
  booked: count,
  walkInsChef: count,
  temp,
  condition,
  tempApp: temp,
  conditionApp: condition,
});

type SaveTonightInput = z.input<typeof inputSchema>;

// Saves tonight's numbers as Adjust left them. The app's weather is the one
// the page showed, sent back so a fetch that fails or changes between showing
// and saving can't replace it, but it only fills an app value not yet saved.
// The chef's weather is saved only where it differs from the app values saved
// with it, so an Auto value the chef leaves alone stays Auto. Covers is worked
// out afresh from the bookings, walk-ins and condition. Null when saved; the
// form then returns to Today.
export async function saveTonight(
  input: SaveTonightInput,
): Promise<{ error: string } | null> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the numbers and try again." };
  const { date, booked, walkInsChef, temp, condition, ...sent } = parsed.data;

  try {
    const tonight = await getTonight();
    if (!tonight) return { error: "No restaurant yet." };
    // A page left open past midnight would otherwise save an old night's
    // numbers into tonight's row.
    if (date !== tonight.date) {
      return { error: "This page is out of date. Go back to Today." };
    }

    const { night } = tonight;
    const tempApp = night.tempApp ?? sent.tempApp;
    const conditionApp = night.conditionApp ?? sent.conditionApp;
    const values = {
      booked,
      walkInsApp: night.walkInsApp,
      walkInsChef,
      tempApp,
      tempChef: temp === tempApp ? null : temp,
      conditionApp,
      conditionChef: condition === conditionApp ? null : condition,
    };
    const row = {
      ...values,
      covers: forecastCovers({ ...values, covers: null }).covers?.value ?? null,
    };

    await db
      .insert(serviceForecast)
      .values({
        restaurantId: tonight.restaurantId,
        date: tonight.date,
        service: "dinner",
        ...row,
      })
      .onConflictDoUpdate({
        target: [
          serviceForecast.restaurantId,
          serviceForecast.date,
          serviceForecast.service,
        ],
        set: row,
      });
  } catch (error) {
    console.error("Saving tonight failed:", error);
    return { error: "Couldn't save. Try again." };
  }

  // revalidatePath makes a Today or Prep this browser already visited
  // refresh when it is shown again, so returning to it finds no stale numbers.
  revalidatePath("/");
  revalidatePath("/prep");
  // Sales shows a recorded night's saved covers as its app forecast.
  revalidatePath("/sales");
  return null;
}
