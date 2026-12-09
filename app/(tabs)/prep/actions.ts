"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  dish,
  dishComponent,
  dishSale,
  prepItem,
  prepList,
  serviceForecast,
  serviceRecord,
} from "@/db/schema";
import {
  BATCH_STEP,
  forecastDishes,
  prepAmounts,
  servingsNeeded,
} from "@/lib/prep";
import {
  activeDishes,
  getTonight,
  pastDinners,
  tonightsDate,
} from "@/lib/tonight";

const date = z.iso.date();

// Builds tonight's prep list from the saved covers and the counts as they
// stand, or rebuilds it once counts, covers, an active recipe or a dish change. A rebuild rewrites
// forecast_amount and batches_app and keeps the chef's batches, notes and
// done checks. Null when built.
export async function buildPrepList(input: {
  date: string;
}): Promise<{ error: string } | null> {
  const parsed = z.object({ date }).safeParse(input);
  if (!parsed.success) return { error: "Couldn't build. Try again." };

  try {
    // The list's built-at time, taken before anything is read, so a count,
    // bookings or recipe save that starts after this gets a later updated_at
    // and Prep's stale check flags it. A string, so Postgres keeps its microseconds.
    const {
      rows: [{ now: builtAt }],
    } = await db.execute<{ now: string }>(sql`select now()`);
    const tonight = await getTonight();
    if (!tonight) return { error: "No restaurant yet." };
    // A page left open past midnight would otherwise build tonight's list.
    if (parsed.data.date !== tonight.date) {
      return { error: "This page is out of date. Go back to Today." };
    }
    const { restaurantId, forecastId, night, recipes } = tonight;
    // covers comes from tonight's row, so a saved covers means forecastId is
    // set too; checking both narrows the types.
    if (night.covers === null || forecastId === null) {
      return { error: "Set tonight's covers on Adjust first." };
    }
    if (recipes.length === 0) return { error: "No recipes yet." };

    const [dishes, components, records, sales] = await Promise.all([
      db
        .select({ id: dish.id, special: dish.special, estimate: dish.estimate })
        .from(dish)
        .where(activeDishes(restaurantId)),
      // Components of the active dishes, the only ones with plates.
      db
        .select({
          dishId: dishComponent.dishId,
          recipeId: dishComponent.recipeId,
          servings: dishComponent.servings,
        })
        .from(dishComponent)
        .innerJoin(dish, eq(dish.id, dishComponent.dishId))
        .where(activeDishes(restaurantId)),
      // Every past dinner, as forecastDishes requires.
      db
        .select({
          id: serviceRecord.id,
          date: serviceRecord.date,
          covers: serviceRecord.covers,
        })
        .from(serviceRecord)
        .where(pastDinners(restaurantId, tonight.date)),
      // Their sales of the active dishes; forecastDishes reads no others, so
      // leaving the rest out only reads fewer rows.
      db
        .select({
          recordId: dishSale.serviceRecordId,
          dishId: dish.id,
          qty: dishSale.qty,
        })
        .from(dishSale)
        .innerJoin(
          serviceRecord,
          eq(serviceRecord.id, dishSale.serviceRecordId),
        )
        .innerJoin(
          dish,
          and(eq(dish.id, dishSale.dishId), activeDishes(restaurantId)),
        )
        .where(pastDinners(restaurantId, tonight.date)),
    ]);

    const nights = new Map(
      records.map((r) => [
        r.id,
        { ...r, sales: [] as { dishId: number; qty: number }[] },
      ]),
    );
    for (const sale of sales) {
      nights.get(sale.recordId)?.sales.push({
        dishId: sale.dishId,
        qty: sale.qty,
      });
    }
    const plates = forecastDishes(night.covers, dishes, [...nights.values()]);
    const servings = servingsNeeded(components, plates);

    await db.transaction(async (tx) => {
      // updated_at is the built-at time Prep's stale check compares counts,
      // tonight's row, the active recipes and the dishes against; updating it also makes returning give an
      // existing list's id.
      const builtAtValue = sql`${builtAt}`;
      const [list] = await tx
        .insert(prepList)
        .values({ serviceForecastId: forecastId, updatedAt: builtAtValue })
        .onConflictDoUpdate({
          target: prepList.serviceForecastId,
          set: { updatedAt: builtAtValue },
        })
        .returning({ id: prepList.id });
      await tx
        .insert(prepItem)
        .values(
          recipes.map((r) => ({
            prepListId: list.id,
            recipeId: r.id,
            ...prepAmounts({
              ...r,
              onHand: r.amount,
              servings: servings.get(r.id) ?? 0,
            }),
          })),
        )
        .onConflictDoUpdate({
          target: [prepItem.prepListId, prepItem.recipeId],
          // excluded is the row this insert proposed for the recipe.
          set: {
            forecastAmount: sql`excluded.${sql.identifier(prepItem.forecastAmount.name)}`,
            batchesApp: sql`excluded.${sql.identifier(prepItem.batchesApp.name)}`,
          },
        });
    });
  } catch (error) {
    console.error("Building the prep list failed:", error);
    return { error: "Couldn't build. Try again." };
  }

  // Prep shows the new list, and a Today this browser already visited is
  // marked stale, for its checklist and the switcher's prep status, as is
  // order Today, for the switcher's.
  revalidatePath("/prep");
  revalidatePath("/");
  revalidatePath("/order");
  return null;
}

// One line's change: any of the chef's batches, note and done check, at
// least one. Batches are multiples of BATCH_STEP, as prepAmounts rounds them;
// z.number() rejects Infinity, so this holds prep_item_amounts' finite bound
// too. Each field is checked against undefined, since a key sent as
// undefined is still there after parsing, and Drizzle drops it from set().
const itemSchema = z
  .object({
    date,
    recipeId: z.int().positive(),
    batchesChef: z
      .number()
      .min(0)
      .refine((n) => Number.isInteger(n / BATCH_STEP))
      .nullable()
      .optional(),
    note: z
      .string()
      .trim()
      .max(200)
      .transform((note) => note || null)
      .nullable()
      .optional(),
    done: z.boolean().optional(),
  })
  .refine(
    (d) =>
      d.batchesChef !== undefined ||
      d.note !== undefined ||
      d.done !== undefined,
  );

// Saves what the chef changed on one line of tonight's list, and only that.
// Null when saved.
//
// Unlike the other actions it skips getTonight, so the save is one query: the
// line is found through tonight's dinner row by date, with no restaurant.
// That finds the right list because buildPrepList adds lines only for
// getTonight's recipes, which belong to that night's restaurant.
export async function savePrepItem(
  input: z.input<typeof itemSchema>,
): Promise<{ error: string } | null> {
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the line and try again." };
  const { date, recipeId, ...change } = parsed.data;

  try {
    // A page left open past midnight would otherwise edit tonight's list.
    if (date !== (await tonightsDate())) {
      return { error: "This page is out of date. Go back to Today." };
    }
    const [saved] = await db
      .update(prepItem)
      .set(change)
      .where(
        and(
          eq(prepItem.recipeId, recipeId),
          inArray(
            prepItem.prepListId,
            db
              .select({ id: prepList.id })
              .from(prepList)
              .innerJoin(
                serviceForecast,
                eq(serviceForecast.id, prepList.serviceForecastId),
              )
              .where(
                and(
                  eq(serviceForecast.date, date),
                  eq(serviceForecast.service, "dinner"),
                ),
              ),
          ),
        ),
      )
      .returning({ recipeId: prepItem.recipeId });
    if (!saved) return { error: "This page is out of date. Go back to Today." };
  } catch (error) {
    console.error("Saving a prep line failed:", error);
    return { error: "Couldn't save. Try again." };
  }

  revalidatePath("/prep");
  return null;
}
