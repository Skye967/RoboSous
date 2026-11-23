import { describe, expect, it } from "vitest";
import {
  batchesToMake,
  forecastDishes,
  prepAmounts,
  servingsNeeded,
} from "./prep";

describe("forecastDishes", () => {
  const burger = { id: 1, special: false, estimate: 10 };
  const duck = { id: 3, special: true, estimate: 12 };

  it("scales each dish's mix to tonight's covers", () => {
    expect(
      forecastDishes(
        200,
        [burger],
        [
          { date: "2026-11-01", covers: 100, sales: [{ dishId: 1, qty: 20 }] },
          { date: "2026-11-02", covers: 150, sales: [{ dishId: 1, qty: 30 }] },
        ],
      ),
    ).toEqual(new Map([[1, 40]]));
  });

  it("takes the mix from the dish's first sale by date", () => {
    // 30 sold over the 200 covers from 11-02 on; not from 11-03, the first
    // in the list, and not over all three nights.
    expect(
      forecastDishes(
        200,
        [burger],
        [
          { date: "2026-11-03", covers: 100, sales: [{ dishId: 1, qty: 20 }] },
          { date: "2026-11-01", covers: 100, sales: [] },
          { date: "2026-11-02", covers: 100, sales: [{ dishId: 1, qty: 10 }] },
        ],
      ),
    ).toEqual(new Map([[1, 30]]));
  });

  it("counts nights it sold none after its first sale, not nights with no covers", () => {
    expect(
      forecastDishes(
        300,
        [burger],
        [
          { date: "2026-11-01", covers: 100, sales: [{ dishId: 1, qty: 20 }] },
          { date: "2026-11-02", covers: 100, sales: [] },
          { date: "2026-11-03", covers: 100, sales: [{ dishId: 1, qty: 0 }] },
          { date: "2026-11-04", covers: 0, sales: [{ dishId: 1, qty: 5 }] },
        ],
      ),
    ).toEqual(new Map([[1, 20]]));
  });

  it("counts a night's covers once for a dish with two lines", () => {
    expect(
      forecastDishes(
        200,
        [burger],
        [
          {
            date: "2026-11-01",
            covers: 100,
            sales: [
              { dishId: 1, qty: 10 },
              { dishId: 1, qty: 10 },
            ],
          },
        ],
      ),
    ).toEqual(new Map([[1, 40]]));
  });

  it("uses a special's estimate until its first sale", () => {
    expect(forecastDishes(200, [duck], [])).toEqual(new Map([[3, 12]]));
    expect(
      forecastDishes(
        200,
        [duck],
        [{ date: "2026-11-01", covers: 100, sales: [{ dishId: 3, qty: 0 }] }],
      ),
    ).toEqual(new Map([[3, 12]]));
  });

  it("ignores a special's sale on a night with no covers", () => {
    expect(
      forecastDishes(
        200,
        [duck],
        [{ date: "2026-11-01", covers: 0, sales: [{ dishId: 3, qty: 5 }] }],
      ),
    ).toEqual(new Map([[3, 12]]));
  });

  it("doesn't start the mix at a sale on a night with no covers", () => {
    // 10 sold over the 100 covers from 11-03; starting at 11-01 would add
    // 11-02's 100.
    expect(
      forecastDishes(
        200,
        [burger],
        [
          { date: "2026-11-01", covers: 0, sales: [{ dishId: 1, qty: 5 }] },
          { date: "2026-11-02", covers: 100, sales: [] },
          { date: "2026-11-03", covers: 100, sales: [{ dishId: 1, qty: 10 }] },
        ],
      ),
    ).toEqual(new Map([[1, 20]]));
  });

  it("switches a special to its mix once it sells", () => {
    expect(
      forecastDishes(
        200,
        [duck],
        [{ date: "2026-11-01", covers: 100, sales: [{ dishId: 3, qty: 9 }] }],
      ),
    ).toEqual(new Map([[3, 18]]));
  });

  it("forecasts 0 for a regular dish with no sales", () => {
    expect(forecastDishes(200, [burger], [])).toEqual(new Map([[1, 0]]));
  });

  it("ignores sales of dishes it wasn't given", () => {
    expect(
      forecastDishes(
        200,
        [burger],
        [
          {
            date: "2026-11-01",
            covers: 100,
            sales: [
              { dishId: 1, qty: 20 },
              { dishId: 9, qty: 50 },
            ],
          },
        ],
      ),
    ).toEqual(new Map([[1, 40]]));
  });
});

describe("servingsNeeded", () => {
  const shortRib = 10;
  const polenta = 11;
  const greens = 12;
  const components = [
    { dishId: 1, recipeId: shortRib, servings: 1 },
    { dishId: 1, recipeId: polenta, servings: 1 },
    { dishId: 2, recipeId: polenta, servings: 0.5 },
    { dishId: 2, recipeId: greens, servings: 1 },
  ];

  it("sums plates × servings per plate across dishes", () => {
    expect(
      servingsNeeded(
        components,
        new Map([
          [1, 40],
          [2, 20],
        ]),
      ),
    ).toEqual(
      new Map([
        [shortRib, 40],
        [polenta, 50],
        [greens, 20],
      ]),
    );
  });

  it("counts a dish with no forecast as 0 plates", () => {
    expect(servingsNeeded(components, new Map([[2, 20]]))).toEqual(
      new Map([
        [shortRib, 0],
        [polenta, 10],
        [greens, 20],
      ]),
    );
  });
});

describe("prepAmounts", () => {
  // 30 servings fill two ⅓ pans.
  const greens = {
    prepType: "forecast",
    containersPerBatch: 2,
    servingsPerBatch: 30,
    par: null,
    minLevel: null,
  } as const;
  // 24 each per batch, at least 24 before service.
  const shortRib = {
    prepType: "forecast",
    containersPerBatch: 24,
    servingsPerBatch: 24,
    par: 24,
    minLevel: null,
  } as const;
  // Two qt deli per batch, back to 4 when below 2.
  const aioli = {
    prepType: "par",
    containersPerBatch: 2,
    servingsPerBatch: null,
    par: 4,
    minLevel: 2,
  } as const;
  // Three squeeze bottles per batch, topped up to 4 daily.
  const caesar = {
    prepType: "par",
    containersPerBatch: 3,
    servingsPerBatch: null,
    par: 4,
    minLevel: null,
  } as const;

  describe("forecast recipes", () => {
    it("converts servings to containers by servings per batch", () => {
      expect(prepAmounts({ ...greens, servings: 45, onHand: 1 })).toEqual({
        forecastAmount: 3,
        batchesApp: 1,
      });
    });

    it("makes nothing when on hand covers the need", () => {
      expect(prepAmounts({ ...greens, servings: 30, onHand: 2 })).toEqual({
        forecastAmount: 2,
        batchesApp: 0,
      });
      expect(prepAmounts({ ...greens, servings: 30, onHand: 3 })).toEqual({
        forecastAmount: 2,
        batchesApp: 0,
      });
    });

    it("uses the need when it is above the minimum", () => {
      expect(prepAmounts({ ...shortRib, servings: 41, onHand: 0 })).toEqual({
        forecastAmount: 41,
        batchesApp: 2,
      });
    });

    it("lets the minimum before service win on a slow night", () => {
      expect(prepAmounts({ ...shortRib, servings: 10, onHand: 6 })).toEqual({
        forecastAmount: 24,
        batchesApp: 1,
      });
      expect(
        prepAmounts({ ...shortRib, par: null, servings: 10, onHand: 6 }),
      ).toEqual({ forecastAmount: 10, batchesApp: 0.5 });
    });
  });

  describe("par recipes", () => {
    it("makes back up to par when below prep-when-below", () => {
      expect(prepAmounts({ ...aioli, servings: 0, onHand: 1 })).toEqual({
        forecastAmount: 4,
        batchesApp: 1.5,
      });
    });

    it("skips when at or above prep-when-below, keeping par as the target", () => {
      for (const onHand of [2, 3]) {
        expect(prepAmounts({ ...aioli, servings: 0, onHand })).toEqual({
          forecastAmount: 4,
          batchesApp: 0,
        });
      }
    });

    it("tops up daily with no minimum", () => {
      expect(prepAmounts({ ...caesar, servings: 0, onHand: 3 })).toEqual({
        forecastAmount: 4,
        batchesApp: 0.5,
      });
      expect(prepAmounts({ ...caesar, servings: 0, onHand: 2 })).toEqual({
        forecastAmount: 4,
        batchesApp: 1,
      });
    });

    it("makes nothing at or above par", () => {
      for (const onHand of [4, 5]) {
        expect(prepAmounts({ ...caesar, servings: 0, onHand })).toEqual({
          forecastAmount: 4,
          batchesApp: 0,
        });
      }
    });

    it("ignores servings", () => {
      expect(prepAmounts({ ...caesar, servings: 500, onHand: 4 })).toEqual({
        forecastAmount: 4,
        batchesApp: 0,
      });
    });
  });

  it("rounds up to the next half batch", () => {
    const batches = (servings: number) =>
      prepAmounts({ ...greens, servings, onHand: 0 }).batchesApp;
    expect(batches(10)).toBe(0.5); // ⅓ batch
    expect(batches(15)).toBe(0.5); // exactly ½
    expect(batches(15.03)).toBe(1); // 0.501 batch
    expect(batches(30)).toBe(1); // exactly 1
    expect(batches(31)).toBe(1.5); // just over 1
    expect(batches(45)).toBe(1.5); // exactly 1½
    expect(batches(46)).toBe(2); // just over 1½
    expect(batches(130)).toBe(4.5); // 4⅓
  });

  it("counts an uncounted recipe as 0 on hand", () => {
    expect(prepAmounts({ ...greens, servings: 45, onHand: null })).toEqual(
      prepAmounts({ ...greens, servings: 45, onHand: 0 }),
    );
    expect(prepAmounts({ ...aioli, servings: 0, onHand: null })).toEqual({
      forecastAmount: 4,
      batchesApp: 2,
    });
  });

  it("lands on an exact ½ or whole batch with fractional amounts", () => {
    expect(
      prepAmounts({
        ...caesar,
        containersPerBatch: 1,
        par: 2.2,
        servings: 0,
        onHand: 1.2,
      }).batchesApp,
    ).toBe(1);
    expect(
      prepAmounts({
        ...caesar,
        containersPerBatch: 0.6,
        par: 1.5,
        servings: 0,
        onHand: 1.2,
      }).batchesApp,
    ).toBe(0.5);
    // 50 plates at 1.1 servings each.
    expect(
      prepAmounts({
        ...greens,
        containersPerBatch: 1,
        servingsPerBatch: 11,
        servings: 50 * 1.1,
        onHand: 0,
      }).batchesApp,
    ).toBe(5);
  });
});

describe("batchesToMake", () => {
  it("uses the app's batches until the chef overrides them", () => {
    expect(batchesToMake({ batchesApp: 2, batchesChef: null })).toBe(2);
    expect(batchesToMake({ batchesApp: 2, batchesChef: 3 })).toBe(3);
  });

  it("takes a chef override of 0", () => {
    expect(batchesToMake({ batchesApp: 2, batchesChef: 0 })).toBe(0);
  });
});
