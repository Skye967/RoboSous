"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { itemCount, serviceForecast } from "@/db/schema";
import { appWeather, getTonight } from "@/lib/tonight";

// Whole containers plus a ¼, ½ or ¾ partial, under 1000. item_count_amount
// only checks that an amount is at least 0 and finite, so the cap and the
// quarter step are held here. CountForm's MAX mirrors the cap.
const inputSchema = z.object({
  date: z.iso.date(),
  recipeId: z.int().positive(),
  amount: z.number().min(0).lt(1000).multipleOf(0.25),
});

type SaveCountInput = z.input<typeof inputSchema>;

// Saves one recipe's count for tonight, in its container. The first count of
// the night creates tonight's service_forecast row with the walk-in average
// and the weather from the same hour-long cache Today reads, so they usually
// match what Today showed and stay fixed after that. covers stays null on that
// row: it has no bookings yet. Null when saved.
export async function saveCount(
  input: SaveCountInput,
): Promise<{ error: string } | null> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the count and try again." };
  const { date, recipeId, amount } = parsed.data;

  try {
    const tonight = await getTonight();
    if (!tonight) return { error: "No restaurant yet." };
    // A page left open past midnight would otherwise count into tonight.
    if (date !== tonight.date) {
      return { error: "This page is out of date. Go back to Today." };
    }

    const counted = tonight.recipes.find((r) => r.id === recipeId);
    // Pieces are counted whole; every other container takes partials.
    if (
      !counted ||
      (counted.container === "each" && !Number.isInteger(amount))
    ) {
      return { error: "Check the count and try again." };
    }

    let forecastId = tonight.forecastId;
    if (forecastId === null) {
      const weather = await appWeather(tonight);
      // Adjust may have created the row since getTonight read it. The update
      // changes nothing, but unlike doing nothing it makes returning give
      // that row's id.
      const [row] = await db
        .insert(serviceForecast)
        .values({
          restaurantId: tonight.restaurantId,
          date: tonight.date,
          service: "dinner",
          walkInsApp: tonight.night.walkInsApp,
          tempApp: weather.temp,
          conditionApp: weather.condition,
        })
        .onConflictDoUpdate({
          target: [
            serviceForecast.restaurantId,
            serviceForecast.date,
            serviceForecast.service,
          ],
          set: { service: "dinner" },
        })
        .returning({ id: serviceForecast.id });
      forecastId = row.id;
    }

    await db
      .insert(itemCount)
      .values({ serviceForecastId: forecastId, recipeId, amount })
      .onConflictDoUpdate({
        target: [itemCount.serviceForecastId, itemCount.recipeId],
        set: { amount },
      });
  } catch (error) {
    console.error("Saving a count failed:", error);
    return { error: "Couldn't save. Try again." };
  }

  // Count is re-rendered with the saved counts in this response, and a Today
  // and Prep this browser already visited are marked stale, for Today's
  // checklist and Prep's on hand and stale note.
  // refresh() would re-render Count too, but called after revalidatePath it
  // stops the client marking Today stale.
  revalidatePath("/count");
  revalidatePath("/");
  revalidatePath("/prep");
  return null;
}
