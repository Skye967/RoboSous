"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  containerEnum,
  dishComponent,
  itemCount,
  prepTypeEnum,
  recipe,
  serviceForecast,
} from "@/db/schema";
import { demoRestaurant, tonightsDate } from "@/lib/tonight";

type Result = { error: string } | null;

const FAILED = { error: "Couldn't save. Try again." };
const NO_RESTAURANT = { error: "No restaurant yet." };
const GONE = { error: "This recipe is gone." };

// Count, Prep and Today's checklist read the active recipes and their
// containers, so every recipe change shows there too.
function revalidateRecipes() {
  revalidatePath("/setup/recipes");
  revalidatePath("/");
  revalidatePath("/count");
  revalidatePath("/prep");
}

// Adds a recipe with starting values the chef then adjusts; the form opens
// it.
export async function createRecipe(): Promise<
  { id: number } | { error: string }
> {
  let id: number;
  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    [{ id }] = await db
      .insert(recipe)
      .values({
        restaurantId: place.id,
        name: "New recipe",
        prepType: "forecast",
        container: "quart_deli",
        containersPerBatch: 2,
        servingsPerBatch: 32,
        prepMinutes: 15,
      })
      .returning({ id: recipe.id });
  } catch (error) {
    console.error("Creating a recipe failed:", error);
    return FAILED;
  }
  revalidateRecipes();
  return { id };
}

const MAX = 999;
// recipe-form.tsx's MAX_NAME, MAX_AMOUNT, MAX_SERVINGS, MIN_MINUTES and
// MAX_MINUTES mirror these bounds. Which amounts a recipe's type allows, and
// min_level <= par, are left to the recipe_kind and recipe_amounts checks in
// db/schema.ts; the form avoids combinations they refuse.
const amount = z.number().positive().max(MAX);
const inputSchema = z
  .object({
    id: z.int().positive(),
    name: z.string().trim().min(1).max(80).optional(),
    container: z.enum(containerEnum.enumValues).optional(),
    containersPerBatch: amount.optional(),
    servingsPerBatch: z.int().min(1).max(MAX).optional(),
    par: amount.nullable().optional(),
    minLevel: amount.nullable().optional(),
    prepMinutes: z.int().min(5).max(720).optional(),
    active: z.boolean().optional(),
  })
  // At least one field besides id: Drizzle throws on an empty set().
  .refine((d) =>
    Object.entries(d).some(([key, v]) => key !== "id" && v !== undefined),
  );

// Saves what the chef changed on a recipe, and only that. Null when saved.
// Counts are in the recipe's container, so a container change also deletes
// the recipe's count for tonight, in the same transaction: Count then asks
// for it again, and an active recipe's save marks Prep's list out of date.
// Only tonight's count is read, so earlier nights' are left. A
// containersPerBatch change doesn't change what a count means.
export async function saveRecipe(
  input: z.input<typeof inputSchema>,
): Promise<Result> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the details and try again." };
  const { id, ...fields } = parsed.data;

  try {
    const [place, tonight] = await Promise.all([
      demoRestaurant(),
      tonightsDate(),
    ]);
    if (!place) return NO_RESTAURANT;
    const found = await db.transaction(async (tx) => {
      const saved = await tx
        .update(recipe)
        .set(fields)
        .where(and(eq(recipe.id, id), eq(recipe.restaurantId, place.id)))
        .returning({ id: recipe.id });
      if (saved.length === 0) return false;
      if (fields.container !== undefined) {
        await tx.delete(itemCount).where(
          and(
            eq(itemCount.recipeId, id),
            inArray(
              itemCount.serviceForecastId,
              tx
                .select({ id: serviceForecast.id })
                .from(serviceForecast)
                .where(
                  and(
                    eq(serviceForecast.restaurantId, place.id),
                    eq(serviceForecast.date, tonight),
                    eq(serviceForecast.service, "dinner"),
                  ),
                ),
            ),
          ),
        );
      }
      return true;
    });
    if (!found) return GONE;
  } catch (error) {
    console.error("Saving a recipe failed:", error);
    return FAILED;
  }

  revalidateRecipes();
  return null;
}

const switchSchema = z.object({
  id: z.int().positive(),
  to: z.enum(prepTypeEnum.enumValues),
});

// Switches a recipe between forecast and par, after the chef confirmed it.
// Only forecast recipes go on dishes, and the database doesn't enforce it
// (dish_component in db/schema.ts), so switching to par takes the recipe off
// every dish in the same transaction. The new type's amounts start from the
// recipe's: switching to par keeps a forecast minimum as par, else twice the
// batch. A recipe
// already of that type is left alone, so a second tap does nothing.
export async function switchRecipeType(
  input: z.input<typeof switchSchema>,
): Promise<Result> {
  const parsed = switchSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the details and try again." };
  const { id, to } = parsed.data;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const found = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({
          prepType: recipe.prepType,
          container: recipe.container,
          containersPerBatch: recipe.containersPerBatch,
          par: recipe.par,
        })
        .from(recipe)
        .where(and(eq(recipe.id, id), eq(recipe.restaurantId, place.id)))
        .for("update");
      if (!row) return false;
      if (row.prepType === to) return true;

      const batch = row.containersPerBatch;
      if (to === "par") {
        await tx.delete(dishComponent).where(eq(dishComponent.recipeId, id));
        await tx
          .update(recipe)
          .set({
            prepType: "par",
            servingsPerBatch: null,
            par: Math.min(MAX, row.par ?? batch * 2),
            minLevel: null,
          })
          .where(eq(recipe.id, id));
      } else {
        await tx
          .update(recipe)
          .set({
            prepType: "forecast",
            // Counted pieces are servings already; any other container
            // starts at 12 servings each.
            servingsPerBatch: Math.min(
              MAX,
              Math.max(
                1,
                Math.round(row.container === "each" ? batch : 12 * batch),
              ),
            ),
            par: null,
            minLevel: null,
          })
          .where(eq(recipe.id, id));
      }
      return true;
    });
    if (!found) return GONE;
  } catch (error) {
    console.error("Switching a recipe's type failed:", error);
    return FAILED;
  }

  revalidateRecipes();
  return null;
}
