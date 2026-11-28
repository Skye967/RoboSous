"use server";

import { revalidatePath } from "next/cache";
import { and, eq, ilike, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Transaction } from "@/db";
import {
  dish,
  dishComponent,
  dishSale,
  recipe,
  serviceRecord,
} from "@/db/schema";
import { uniqueViolation } from "@/lib/db-errors";
import { demoRestaurant } from "@/lib/tonight";
import {
  FAILED,
  INVALID,
  NO_RESTAURANT,
  type Result,
  hasFields,
} from "../shared";

const GONE = { error: "This dish is gone." };
const POS_TAKEN = {
  error:
    "Another dish on the menu has this POS name. Change one of them first.",
};

// Recipes shows the dishes each recipe is on and which recipes are special,
// Prep tags special recipes, and Sales names each line's dish.
function revalidateDishes() {
  revalidatePath("/restaurant/dishes");
  revalidatePath("/restaurant/recipes");
  revalidatePath("/prep");
  revalidatePath("/restaurant/sales");
}

// Adds a dish the chef then names and fills. A POS name can't be empty and
// is unique among dishes on the menu (dish_pos_name in db/schema.ts), so a
// new one takes "New dish", else the next "New dish N" no dish has, off the
// menu included, so switching one back on never clashes with another's
// placeholder.
export async function createDish(): Promise<
  { id: number } | { error: string }
> {
  let id: number;
  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const taken = new Set(
      (
        await db
          .select({ posName: dish.posName })
          .from(dish)
          .where(
            and(
              eq(dish.restaurantId, place.id),
              ilike(dish.posName, "new dish%"),
            ),
          )
      ).map((d) => d.posName.toLowerCase()),
    );
    let name = "New dish";
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `New dish ${n}`;
    [{ id }] = await db
      .insert(dish)
      .values({
        restaurantId: place.id,
        name,
        posName: name,
        estimate: 10,
      })
      .returning({ id: dish.id });
  } catch (error) {
    console.error("Creating a dish failed:", error);
    return FAILED;
  }
  revalidateDishes();
  return { id };
}

// dish-form.tsx's MAX_NAME and MAX_ESTIMATE mirror these bounds.
const text = z.string().trim().min(1).max(80);
const inputSchema = z
  .object({
    id: z.int().positive(),
    name: text.optional(),
    posName: text.optional(),
    active: z.boolean().optional(),
    special: z.boolean().optional(),
    estimate: z.int().min(0).max(999).optional(),
  })
  .refine(hasFields);

// Saves what the chef changed on a dish, and only that. Null when saved. A
// POS name taken by another dish on the menu is refused by dish_pos_name,
// whether by a rename or by switching this dish back on. Once the dish is on
// the menu under a POS name the save sent, or switched back on, sales lines
// under that name that no dish has are linked to it on every night, as the
// import links them, so its history counts toward the forecast. A line
// already linked to a dish keeps it, even after that dish's POS name
// changes, so its history carries over; a dish that later takes the old name
// gets only lines no dish has. A special switched back on switches its
// plate's recipes back on too, undoing switchOffRecipes' offer when it came
// off.
export async function saveDish(
  input: z.input<typeof inputSchema>,
): Promise<Result> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const { id, ...fields } = parsed.data;

  let recipesOn = false;
  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const refused = await db.transaction(async (tx): Promise<Result> => {
      const [row] = await tx
        .update(dish)
        .set(fields)
        .where(and(eq(dish.id, id), eq(dish.restaurantId, place.id)))
        .returning({
          posName: dish.posName,
          active: dish.active,
          special: dish.special,
        });
      if (!row) return GONE;
      if (fields.active && row.special) {
        const on = await tx
          .update(recipe)
          .set({ active: true })
          .where(
            and(
              eq(recipe.restaurantId, place.id),
              eq(recipe.active, false),
              inArray(
                recipe.id,
                tx
                  .select({ id: dishComponent.recipeId })
                  .from(dishComponent)
                  .where(eq(dishComponent.dishId, id)),
              ),
            ),
          )
          .returning({ id: recipe.id });
        recipesOn = on.length > 0;
      }
      if (row.active && (fields.posName !== undefined || fields.active)) {
        await tx
          .update(dishSale)
          .set({ dishId: id })
          .where(
            and(
              isNull(dishSale.dishId),
              eq(sql`lower(${dishSale.posName})`, sql`lower(${row.posName})`),
              inArray(
                dishSale.serviceRecordId,
                tx
                  .select({ id: serviceRecord.id })
                  .from(serviceRecord)
                  .where(eq(serviceRecord.restaurantId, place.id)),
              ),
            ),
          );
      }
      return null;
    });
    if (refused) return refused;
  } catch (error) {
    if (uniqueViolation(error) === "dish_pos_name") return POS_TAKEN;
    console.error("Saving a dish failed:", error);
    return FAILED;
  }

  revalidateDishes();
  // Today's checklist and Count list the active recipes too.
  if (recipesOn) {
    revalidatePath("/");
    revalidatePath("/count");
  }
  return null;
}

// dish-form.tsx's MAX_SERVINGS mirrors the cap.
const componentSchema = z.object({
  dishId: z.int().positive(),
  recipeId: z.int().positive(),
  servings: z.number().positive().max(99),
});

// Saves the dish's updated_at, which Prep's stale check compares, since a
// change to its recipes leaves no row of the dish's own changed (a removed
// one leaves none at all). False when the dish isn't the restaurant's.
async function touchDish(
  tx: Transaction,
  dishId: number,
  restaurantId: number,
): Promise<boolean> {
  const [touched] = await tx
    .update(dish)
    .set({ updatedAt: sql`now()` })
    .where(and(eq(dish.id, dishId), eq(dish.restaurantId, restaurantId)))
    .returning({ id: dish.id });
  return touched !== undefined;
}

// Puts a recipe on a dish, or changes its servings per plate. Only forecast
// recipes go on dishes, which the database doesn't enforce, so it is checked
// here; the share lock holds the recipe's type until this commits, as
// switchRecipeType locks the row to change it.
export async function saveComponent(
  input: z.input<typeof componentSchema>,
): Promise<Result> {
  const parsed = componentSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const { dishId, recipeId, servings } = parsed.data;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const refused = await db.transaction(async (tx) => {
      const [forecast] = await tx
        .select({ id: recipe.id })
        .from(recipe)
        .where(
          and(
            eq(recipe.id, recipeId),
            eq(recipe.restaurantId, place.id),
            eq(recipe.prepType, "forecast"),
          ),
        )
        .for("share");
      if (!forecast) {
        return { error: "Only forecast recipes go on dishes." };
      }
      if (!(await touchDish(tx, dishId, place.id))) return GONE;
      await tx
        .insert(dishComponent)
        .values({ dishId, recipeId, servings })
        .onConflictDoUpdate({
          target: [dishComponent.dishId, dishComponent.recipeId],
          set: { servings },
        });
      return null;
    });
    if (refused) return refused;
  } catch (error) {
    console.error("Saving a dish's recipe failed:", error);
    return FAILED;
  }

  revalidateDishes();
  return null;
}

const removeSchema = componentSchema.pick({ dishId: true, recipeId: true });

// Takes a recipe off a dish. Already off counts as done.
export async function removeComponent(
  input: z.input<typeof removeSchema>,
): Promise<Result> {
  const parsed = removeSchema.safeParse(input);
  if (!parsed.success) return INVALID;
  const { dishId, recipeId } = parsed.data;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const refused = await db.transaction(async (tx) => {
      if (!(await touchDish(tx, dishId, place.id))) return GONE;
      await tx
        .delete(dishComponent)
        .where(
          and(
            eq(dishComponent.dishId, dishId),
            eq(dishComponent.recipeId, recipeId),
          ),
        );
      return null;
    });
    if (refused) return refused;
  } catch (error) {
    console.error("Taking a recipe off a dish failed:", error);
    return FAILED;
  }

  revalidateDishes();
  return null;
}
