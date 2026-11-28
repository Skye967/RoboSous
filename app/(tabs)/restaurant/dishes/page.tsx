import { Suspense } from "react";
import Link from "next/link";
import { and, asc, eq, max } from "drizzle-orm";
import { z } from "zod";
import {
  NoRestaurant,
  Placeholder,
  caption,
  overline,
  smallCaption,
} from "@/app/(tabs)/shared";
import { db } from "@/db";
import {
  dish,
  dishComponent,
  dishSale,
  recipe,
  serviceRecord,
} from "@/db/schema";
import { demoRestaurant } from "@/lib/tonight";
import { NewItem } from "../new-item";
import { PickedPane } from "../picked-pane";
import { byName, list, listItem, pane } from "../shared";
import { ListPlaceholder } from "../list-placeholder";
import { createDish } from "./actions";
import { DishForm } from "./dish-form";

export default function RestaurantDishes({
  searchParams,
}: PageProps<"/restaurant/dishes">) {
  return (
    <Suspense
      fallback={
        <>
          <ListPlaceholder />
          <div className={pane}>
            <Placeholder cards={["h-80", "h-64"]} />
          </div>
        </>
      }
    >
      <Dishes searchParams={searchParams} />
    </Suspense>
  );
}

// A dish picked with ?dish=<id>; anything else, or a dish that isn't the
// restaurant's, shows the first.
const dishParam = z
  .object({ dish: z.coerce.number().int().positive().optional() })
  .catch({});

async function Dishes({
  searchParams,
}: Pick<PageProps<"/restaurant/dishes">, "searchParams">) {
  const { dish: asked } = dishParam.parse(await searchParams);
  const place = await demoRestaurant();
  if (!place) {
    return (
      <div className={pane}>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Dishes
        </h1>
        <NoRestaurant to="set up dishes" />
      </div>
    );
  }

  const lastNight = db
    .select({ date: max(serviceRecord.date) })
    .from(serviceRecord)
    .where(
      and(
        eq(serviceRecord.restaurantId, place.id),
        eq(serviceRecord.service, "dinner"),
      ),
    );
  const [dishes, components, forecastRecipes, lastSales] = await Promise.all([
    // In the order they were made, so a new dish lands at the end.
    db
      .select({
        id: dish.id,
        name: dish.name,
        posName: dish.posName,
        active: dish.active,
        special: dish.special,
        estimate: dish.estimate,
      })
      .from(dish)
      .where(eq(dish.restaurantId, place.id))
      .orderBy(dish.id),
    db
      .select({
        dishId: dishComponent.dishId,
        recipeId: dishComponent.recipeId,
        name: recipe.name,
        active: recipe.active,
        servings: dishComponent.servings,
      })
      .from(dishComponent)
      .innerJoin(recipe, eq(recipe.id, dishComponent.recipeId))
      .where(eq(recipe.restaurantId, place.id)),
    db
      .select({ id: recipe.id, name: recipe.name })
      .from(recipe)
      .where(
        and(
          eq(recipe.restaurantId, place.id),
          eq(recipe.prepType, "forecast"),
          eq(recipe.active, true),
        ),
      )
      .orderBy(asc(recipe.name)),
    // The last recorded night's lines, for the POS name's match chip.
    db
      .select({
        posName: dishSale.posName,
        qty: dishSale.qty,
        dishId: dishSale.dishId,
      })
      .from(dishSale)
      .innerJoin(serviceRecord, eq(serviceRecord.id, dishSale.serviceRecordId))
      .where(
        and(
          eq(serviceRecord.restaurantId, place.id),
          eq(serviceRecord.service, "dinner"),
          eq(serviceRecord.date, lastNight),
        ),
      ),
  ]);
  const selected = dishes.find((d) => d.id === asked) ?? dishes[0];
  const byDish = Map.groupBy(components, (c) => c.dishId);
  const plate = selected
    ? (byDish.get(selected.id) ?? []).toSorted(byName)
    : [];
  const active = new Set(dishes.filter((d) => d.active).map((d) => d.id));
  // Recipes another dish on the menu still plates, so switching this one off
  // leaves them on; switchOffRecipes checks the same rule.
  const usedElsewhere = new Set(
    components
      .filter((c) => c.dishId !== selected?.id && active.has(c.dishId))
      .map((c) => c.recipeId),
  );

  return (
    <>
      <section aria-label="Dishes" className={list}>
        <div className="flex items-center justify-between pb-2 pl-3">
          <p className={overline}>Dishes</p>
          <NewItem create={createDish} hrefPrefix="/restaurant/dishes?dish=" />
        </div>
        {dishes.map((d) => (
          <Link
            key={d.id}
            href={`/restaurant/dishes?dish=${d.id}`}
            aria-current={d.id === selected?.id ? "page" : undefined}
            className={listItem}
          >
            <span className="font-semibold">{d.name}</span>
            <span className={smallCaption}>
              {summary(
                d,
                byDish.get(d.id)?.filter((c) => c.active).length ?? 0,
              )}
            </span>
          </Link>
        ))}
      </section>
      <PickedPane
        key={selected?.id}
        scroll={asked !== undefined && selected?.id === asked}
      >
        {selected ? (
          <DishForm
            saved={selected}
            components={plate}
            addable={forecastRecipes}
            posChip={posChip(lastSales, selected)}
            // The recipes on this plate no other dish on the menu uses, which
            // switching it off offers to switch off too.
            orphans={plate
              .filter((c) => c.active && !usedElsewhere.has(c.recipeId))
              .map((c) => ({ id: c.recipeId, name: c.name }))}
          />
        ) : (
          <>
            <h1 className="font-heading text-3xl font-semibold tracking-tight">
              Dishes
            </h1>
            <p className={caption}>No dishes yet. Add one with + New.</p>
          </>
        )}
      </PickedPane>
    </>
  );
}

// The chip under the POS name, from the last recorded night's lines: the
// line under that name, else the one linked to this dish under another name.
// Matched only when the line is linked to this dish, since the forecast reads
// a line's dish_id. Null when that night has no dish lines or none is
// recorded.
function posChip(
  lines: { posName: string; qty: number; dishId: number | null }[],
  d: { id: number; posName: string },
): { text: string; matched: boolean } | null {
  if (lines.length === 0) return null;
  const named = lines.find(
    (s) => s.posName.toLowerCase() === d.posName.toLowerCase(),
  );
  if (named) {
    return named.dishId === d.id
      ? { text: `Matched in last CSV · ${named.qty} sold`, matched: true }
      : { text: "In last CSV, not linked to this dish", matched: false };
  }
  const linked = lines.find((s) => s.dishId === d.id);
  return {
    text: linked
      ? `Not in last CSV · ${linked.qty} sold there as ${linked.posName}`
      : "Not found in last CSV yet",
    matched: false,
  };
}

// The line under a dish's name in the list: "Special · starts at ~12 a night",
// "2 prep recipes", counting those in use.
function summary(
  d: { active: boolean; special: boolean; estimate: number },
  recipes: number,
) {
  if (!d.active) return "Off the menu";
  if (d.special) return `Special · starts at ~${d.estimate} a night`;
  if (recipes === 0) return "No prep recipes";
  return `${recipes} prep ${recipes === 1 ? "recipe" : "recipes"}`;
}
