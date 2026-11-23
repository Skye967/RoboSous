import type { prepTypeEnum } from "@/db/schema";

type PrepType = (typeof prepTypeEnum.enumValues)[number];

// Plates of each dish tonight, keyed by dish id: tonight's covers × the dish's
// mix, its sales ÷ covers over every night from its first sale on, so a dish
// added partway through isn't diluted by the nights before it. Nights with no
// covers are left out, sales and all; nights it sold none after its first sale
// count. Until that first sale a special uses its estimate, a nightly count not
// scaled by covers, and a regular dish forecasts 0. Unrounded, because rounding
// happens per batch.
//
// nights must be every past night and dishes only the active ones: a shorter
// history can move a dish's first sale later, dropping nights it sold none and
// over-forecasting it, and a switched-off dish keeps its sales, so it would
// still get plates.
//
// Dates are ISO strings, as Drizzle's date() returns them, so < orders them.
// Covers are summed per night, not per sale line, because a dish can have two
// lines on a night: two POS names matched to it, such as "Short Rib" and
// "SHORT RIB".
export function forecastDishes(
  covers: number,
  dishes: { id: number; special: boolean; estimate: number }[],
  nights: {
    date: string;
    covers: number;
    sales: { dishId: number; qty: number }[];
  }[],
): Map<number, number> {
  const sold = new Map<number, { qty: number; first: string }>();
  for (const night of nights) {
    if (night.covers === 0) continue;
    for (const sale of night.sales) {
      if (sale.qty === 0) continue;
      const total = sold.get(sale.dishId);
      if (!total) {
        sold.set(sale.dishId, { qty: sale.qty, first: night.date });
      } else {
        total.qty += sale.qty;
        if (night.date < total.first) total.first = night.date;
      }
    }
  }

  return new Map(
    dishes.map((dish) => {
      const total = sold.get(dish.id);
      if (!total) return [dish.id, dish.special ? dish.estimate : 0];
      let nightCovers = 0;
      for (const night of nights) {
        if (night.date >= total.first) nightCovers += night.covers;
      }
      return [dish.id, (covers * total.qty) / nightCovers];
    }),
  );
}

// Servings of each recipe the dishes need, keyed by recipe id. A recipe on no
// dish is missing, which means 0.
export function servingsNeeded(
  components: { dishId: number; recipeId: number; servings: number }[],
  dishes: Map<number, number>,
): Map<number, number> {
  const servings = new Map<number, number>();
  for (const c of components) {
    const plates = dishes.get(c.dishId) ?? 0;
    servings.set(
      c.recipeId,
      (servings.get(c.recipeId) ?? 0) + plates * c.servings,
    );
  }
  return servings;
}

// The values saved on prep_item when the list is built. forecastAmount is the
// target in containers, as prepItem's forecast_amount in db/schema.ts.
//
// par means different things by prepType: for a forecast recipe it is the
// minimum before service; for a par recipe, what it is made back up to, with
// minLevel as "prep when below" and no minLevel meaning a daily top-up. The
// recipe_kind check in db/schema.ts makes servingsPerBatch set on a forecast
// recipe and par set on a par recipe. A null onHand means not counted, and
// counts as 0.
// Batches are made whole or half. prepAmounts rounds up to it, Prep's stepper
// steps by it and savePrepItem accepts multiples of it.
export const BATCH_STEP = 0.5;

export function prepAmounts(item: {
  prepType: PrepType;
  containersPerBatch: number;
  servingsPerBatch: number | null;
  par: number | null;
  minLevel: number | null;
  onHand: number | null;
  servings: number;
}): { forecastAmount: number; batchesApp: number } {
  const onHand = item.onHand ?? 0;
  let target: number;
  let shortfall: number;
  if (item.prepType === "forecast") {
    const need =
      (item.servings * item.containersPerBatch) / item.servingsPerBatch!;
    target = Math.max(need, item.par ?? 0);
    shortfall = target - onHand;
  } else {
    target = item.par!;
    const below = item.minLevel === null || onHand < item.minLevel;
    shortfall = below ? target - onHand : 0;
  }

  // The shortfall rounds up to the next BATCH_STEP. Rounded to 6 places
  // first, so float noise from fractional amounts (2.2 − 1.2 =
  // 1.0000000000000002) doesn't push an exact step over.
  const batches = Math.round((shortfall / item.containersPerBatch) * 1e6) / 1e6;
  return {
    forecastAmount: target,
    batchesApp: batches <= 0 ? 0 : Math.ceil(batches / BATCH_STEP) * BATCH_STEP,
  };
}

// The chef's batches when set; null means not overridden, and 0 is an
// override.
export function batchesToMake(item: {
  batchesApp: number;
  batchesChef: number | null;
}): number {
  return item.batchesChef ?? item.batchesApp;
}
