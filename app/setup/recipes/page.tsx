import { Suspense } from "react";
import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { cn } from "cn";
import {
  CONTAINERS,
  NoRestaurant,
  Placeholder,
  caption,
  inContainer,
  overline,
  quarters,
  smallCaption,
} from "@/app/(tabs)/shared";
import { db } from "@/db";
import { dish, dishComponent, recipe } from "@/db/schema";
import { demoRestaurant, specialRecipes } from "@/lib/tonight";
import { pane } from "../shared";
import { NewRecipe } from "./new-recipe";
import { RecipeForm } from "./recipe-form";

export default function SetupRecipes({
  searchParams,
}: PageProps<"/setup/recipes">) {
  return (
    <Suspense
      fallback={
        <div className={pane}>
          <Placeholder cards={["h-96", "h-80"]} />
        </div>
      }
    >
      <Recipes searchParams={searchParams} />
    </Suspense>
  );
}

// A recipe picked with ?recipe=<id>; anything else, or a recipe that isn't
// the restaurant's, shows the first.
const recipeParam = z
  .object({ recipe: z.coerce.number().int().positive().optional() })
  .catch({});

async function Recipes({
  searchParams,
}: Pick<PageProps<"/setup/recipes">, "searchParams">) {
  const { recipe: asked } = recipeParam.parse(await searchParams);
  const place = await demoRestaurant();
  if (!place) {
    return (
      <div className={pane}>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Recipes
        </h1>
        <NoRestaurant to="set up recipes" />
      </div>
    );
  }

  const [recipes, special, components] = await Promise.all([
    // In the order they were made, so a new recipe lands at the end.
    db
      .select({
        id: recipe.id,
        name: recipe.name,
        prepType: recipe.prepType,
        container: recipe.container,
        containersPerBatch: recipe.containersPerBatch,
        servingsPerBatch: recipe.servingsPerBatch,
        par: recipe.par,
        minLevel: recipe.minLevel,
        prepMinutes: recipe.prepMinutes,
        active: recipe.active,
      })
      .from(recipe)
      .where(eq(recipe.restaurantId, place.id))
      .orderBy(recipe.id),
    specialRecipes(place.id),
    // Every dish using each recipe, off the menu too, since switching a
    // recipe to par takes it off those as well.
    db
      .select({
        recipeId: dishComponent.recipeId,
        name: dish.name,
        active: dish.active,
        servings: dishComponent.servings,
      })
      .from(dishComponent)
      .innerJoin(dish, eq(dish.id, dishComponent.dishId))
      .where(eq(dish.restaurantId, place.id))
      .orderBy(asc(dish.name)),
  ]);
  const selected = recipes.find((r) => r.id === asked) ?? recipes[0];

  return (
    <>
      <section
        aria-label="Recipes"
        className="flex shrink-0 flex-col gap-1 border-b px-3 py-6 lg:w-68 lg:border-r lg:border-b-0 lg:pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <div className="flex items-center justify-between pb-2 pl-3">
          <p className={overline}>Recipes</p>
          <NewRecipe />
        </div>
        {recipes.map((r) => {
          const current = r.id === selected?.id;
          return (
            <Link
              key={r.id}
              href={`/setup/recipes?recipe=${r.id}`}
              aria-current={current ? "page" : undefined}
              className={cn(
                "flex min-h-14 flex-col justify-center gap-0.5 rounded-xl px-3 py-2",
                current && "bg-primary-tint text-primary-text-strong",
              )}
            >
              <span className="font-semibold">{r.name}</span>
              <span className={smallCaption}>
                {summary(r, special.has(r.id))}
              </span>
            </Link>
          );
        })}
      </section>
      <div className={pane}>
        {selected ? (
          <RecipeForm
            key={selected.id}
            saved={selected}
            special={special.has(selected.id)}
            usedIn={components.filter((c) => c.recipeId === selected.id)}
          />
        ) : (
          <>
            <h1 className="font-heading text-3xl font-semibold tracking-tight">
              Recipes
            </h1>
            <p className={caption}>No recipes yet. Add one with + New.</p>
          </>
        )}
      </div>
    </>
  );
}

// The line under a recipe's name in the list: "Par 4 qt delis · under 2",
// "Forecast · qt deli · min 24".
function summary(
  r: {
    prepType: "forecast" | "par";
    container: keyof typeof CONTAINERS;
    par: number | null;
    minLevel: number | null;
    active: boolean;
  },
  special: boolean,
) {
  if (!r.active) return "Not in use";
  if (r.prepType === "par") {
    return [
      `Par ${inContainer(r.par ?? 0, r.container)}`,
      r.minLevel !== null && `under ${quarters(r.minLevel)}`,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  return [
    special ? "Special" : "Forecast",
    CONTAINERS[r.container].one,
    r.par !== null && `min ${quarters(r.par)}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
