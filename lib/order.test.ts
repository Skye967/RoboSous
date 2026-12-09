import { describe, expect, it } from "vitest";
import {
  buildOrderList,
  dayOrder,
  guideVendors,
  lastCounts,
  orderAmount,
  recalcOrderList,
  sheetBands,
  vendorBands,
} from "./order";

describe("orderAmount", () => {
  it("rounds up to a whole unit", () => {
    expect(orderAmount(4, 1.25)).toBe(3);
    expect(orderAmount(2, 1.75)).toBe(1);
  });

  it("doesn't round an exact fractional difference up", () => {
    expect(orderAmount(2.2, 1.2)).toBe(1);
  });

  it("orders none at or above par", () => {
    expect(orderAmount(4, 4)).toBe(0);
    expect(orderAmount(4, 6.5)).toBe(0);
  });

  it("has no amount without a par", () => {
    expect(orderAmount(null, 2)).toBeNull();
  });
});

describe("buildOrderList", () => {
  const guide = [
    { id: 1, name: "Heavy cream", unit: "case", vendorName: "Dairy", par: 2 },
    { id: 2, name: "Lemons", unit: "case", vendorName: "Produce", par: 1 },
    { id: 3, name: "Burrata", unit: "each", vendorName: "Dairy", par: 12 },
    { id: 4, name: "Parmesan", unit: "lb", vendorName: "Dairy", par: null },
    { id: 5, name: "Thyme", unit: "bunch", vendorName: "Produce", par: 6 },
  ];

  it("lists counted items only, in guide order", () => {
    const list = buildOrderList(guide, [
      { name: "burrata", quantity: 4 },
      { name: "Heavy cream", quantity: 0.5 },
      { name: "Lemons", quantity: 1 },
      { name: "Parmesan", quantity: 1 },
    ]);
    expect(list).toEqual([
      {
        guideItemId: 1,
        name: "Heavy cream",
        unit: "case",
        vendorName: "Dairy",
        par: 2,
        amountApp: 2,
      },
      {
        guideItemId: 2,
        name: "Lemons",
        unit: "case",
        vendorName: "Produce",
        par: 1,
        amountApp: 0,
      },
      {
        guideItemId: 3,
        name: "Burrata",
        unit: "each",
        vendorName: "Dairy",
        par: 12,
        amountApp: 8,
      },
      {
        guideItemId: 4,
        name: "Parmesan",
        unit: "lb",
        vendorName: "Dairy",
        par: null,
        amountApp: null,
      },
    ]);
  });

  it("leaves out a count line whose guide item was deleted", () => {
    expect(buildOrderList(guide, [{ name: "Shallots", quantity: 2 }])).toEqual(
      [],
    );
  });
});

describe("recalcOrderList", () => {
  const line = {
    id: 7,
    name: "Burrata",
    vendorNameChef: null,
    par: 12,
    amountApp: 8,
    amountChef: null,
    countAtEdit: null,
  };
  const edited = { ...line, amountChef: 6, countAtEdit: 4 };

  it("recalculates an untouched line from the new count", () => {
    const [recalced] = recalcOrderList(
      [line],
      [{ name: "burrata", quantity: 10 }],
    );
    expect(recalced).toEqual({
      ...line,
      count: 10,
      amountApp: 2,
      countChanged: false,
    });
  });

  it("keeps the chef's amount and flags the changed count", () => {
    const [recalced] = recalcOrderList(
      [edited],
      [{ name: "Burrata", quantity: 10 }],
    );
    expect(recalced).toEqual({
      ...edited,
      count: 10,
      amountApp: 2,
      countChanged: true,
    });
  });

  it("doesn't flag a chef amount when the count is the same", () => {
    const [recalced] = recalcOrderList(
      [edited],
      [{ name: "Burrata", quantity: 4 }],
    );
    expect(recalced.countChanged).toBe(false);
  });

  it("clears the flag after Reset to app", () => {
    const counts = [{ name: "Burrata", quantity: 10 }];
    expect(recalcOrderList([edited], counts)[0].countChanged).toBe(true);
    const reset = { ...edited, amountChef: null, countAtEdit: null };
    expect(recalcOrderList([reset], counts)[0]).toEqual({
      ...reset,
      count: 10,
      amountApp: 2,
      countChanged: false,
    });
  });

  it("flags a chef amount set before the item was counted", () => {
    const uncounted = { ...line, amountChef: 3, countAtEdit: null };
    const [stillUncounted] = recalcOrderList([uncounted], []);
    expect(stillUncounted).toEqual({
      ...uncounted,
      count: null,
      amountApp: null,
      countChanged: false,
    });

    const [nowCounted] = recalcOrderList(
      [uncounted],
      [{ name: "Burrata", quantity: 2 }],
    );
    expect(nowCounted.countChanged).toBe(true);
  });

  it("doesn't flag where the app has no amount to offer", () => {
    const [noLongerCounted] = recalcOrderList([edited], []);
    expect(noLongerCounted).toEqual({
      ...edited,
      count: null,
      amountApp: null,
      countChanged: false,
    });

    const noPar = { ...edited, par: null };
    const [recalced] = recalcOrderList(
      [noPar],
      [{ name: "Burrata", quantity: 10 }],
    );
    expect(recalced).toEqual({
      ...noPar,
      count: 10,
      amountApp: null,
      countChanged: false,
    });
  });
});

describe("vendorBands", () => {
  const line = {
    name: "Burrata",
    vendorName: "Dairy",
    vendorNameChef: null as string | null,
    amountApp: 3 as number | null,
    amountChef: null as number | null,
  };

  it("groups under the chef's vendor when set, keeping the lines' order", () => {
    const bands = vendorBands([
      { ...line, name: "A" },
      { ...line, name: "B", vendorNameChef: "Produce" },
      { ...line, name: "C" },
    ]);
    expect(bands.map((b) => [b.vendorName, b.rows.map((l) => l.name)])).toEqual(
      [
        ["Dairy", ["A", "C"]],
        ["Produce", ["B"]],
      ],
    );
  });

  it("puts vendors that differ only in case in one band", () => {
    const bands = vendorBands([
      { ...line, name: "A" },
      { ...line, name: "B", vendorNameChef: "dairy" },
    ]);
    expect(bands).toHaveLength(1);
    expect(bands[0].vendorName).toBe("Dairy");
  });

  it("splits out lines at par, but not a chef's 0", () => {
    const [band] = vendorBands([
      { ...line, name: "A", amountApp: 0 },
      { ...line, name: "B", amountApp: 0, amountChef: 0 },
      { ...line, name: "C", amountApp: null },
    ]);
    expect(band.atPar.map((l) => l.name)).toEqual(["A"]);
    expect(band.rows.map((l) => l.name)).toEqual(["B", "C"]);
  });
});

describe("dayOrder", () => {
  const line = {
    name: "Burrata",
    vendorName: "Dairy",
    vendorNameChef: null as string | null,
    par: 4 as number | null,
    amountChef: null as number | null,
    countAtEdit: null as number | null,
  };
  const counts = [
    { name: "A", quantity: 1 },
    { name: "B", quantity: 1 },
    { name: "C", quantity: 9 },
  ];

  it("keeps the bands with rows and totals them", () => {
    const { bands, rows } = dayOrder(
      [
        { ...line, name: "A" },
        { ...line, name: "B" },
        { ...line, name: "C", vendorName: "Produce" },
      ],
      counts,
    );
    expect(bands.map((b) => b.vendorName)).toEqual(["Dairy"]);
    expect(rows).toBe(2);
  });

  it("keeps only the vendor's band, by the chef's vendor, ignoring case", () => {
    const { bands, rows } = dayOrder(
      [
        { ...line, name: "A" },
        { ...line, name: "B", vendorNameChef: "Produce" },
      ],
      counts,
      "produce",
    );
    expect(bands.map((b) => b.rows.map((l) => l.name))).toEqual([["B"]]);
    expect(rows).toBe(1);
  });
});

describe("sheetBands", () => {
  const line = (name: string, section: string | null, addedByChef = false) => ({
    name,
    section,
    addedByChef,
  });
  const shape = (
    bands: ReturnType<typeof sheetBands<ReturnType<typeof line>>>,
  ) => bands.map((b) => [b.heading, b.lines.map((l) => l.name)]);

  it("bands by heading in the order each first appears", () => {
    const bands = sheetBands([
      line("Onions", "Walk-in"),
      line("Flour", "Dry storage"),
      line("Cream", "Walk-in"),
    ]);
    expect(shape(bands)).toEqual([
      ["Walk-in", ["Onions", "Cream"]],
      ["Dry storage", ["Flour"]],
    ]);
  });

  it("puts a line with no heading under the last heading above it", () => {
    const bands = sheetBands([line("Onions", "Walk-in"), line("Lemons", null)]);
    expect(shape(bands)).toEqual([["Walk-in", ["Onions", "Lemons"]]]);
  });

  it("bands lines before any heading under a null heading", () => {
    const bands = sheetBands([line("Salt", null), line("Onions", "Walk-in")]);
    expect(shape(bands)).toEqual([
      [null, ["Salt"]],
      ["Walk-in", ["Onions"]],
    ]);
  });

  it("puts the chef's lines last, under Added by you", () => {
    expect(
      shape(sheetBands([line("Basil", null, true), line("Onions", "Walk-in")])),
    ).toEqual([
      ["Walk-in", ["Onions"]],
      ["Added by you", ["Basil"]],
    ]);
    expect(shape(sheetBands([line("Onions", "Walk-in")]))).toEqual([
      ["Walk-in", ["Onions"]],
    ]);
  });
});

describe("lastCounts", () => {
  const line = (id: number, name: string, guideItemId: number | null) => ({
    id,
    name,
    guideItemId,
  });
  const names = (pairs: Map<number, { name: string }>) =>
    Object.fromEntries([...pairs].map(([id, l]) => [id, l.name]));

  it("pairs by guide item across a rename", () => {
    const pairs = lastCounts(
      [line(1, "Yellow onion", 5)],
      [line(0, "Onion", 5)],
    );
    expect(names(pairs)).toEqual({ 1: "Onion" });
  });

  it("pairs by name, ignoring case, when either line is unlinked", () => {
    expect(
      names(lastCounts([line(1, "basil", null)], [line(0, "Basil", 7)])),
    ).toEqual({ 1: "Basil" });
    expect(
      names(lastCounts([line(1, "Basil", 7)], [line(0, "basil", null)])),
    ).toEqual({ 1: "basil" });
  });

  it("doesn't pair lines linked to different items by name", () => {
    expect(lastCounts([line(1, "Onion", 9)], [line(0, "Onion", 5)]).size).toBe(
      0,
    );
  });

  it("doesn't pair a line paired by item again by name", () => {
    const pairs = lastCounts(
      [line(1, "Yellow onion", 5), line(2, "Onion", null)],
      [line(0, "Onion", 5)],
    );
    expect(names(pairs)).toEqual({ 1: "Onion" });
  });
});

describe("guideVendors", () => {
  it("lists each vendor once, in the guide's order", () => {
    expect(
      guideVendors([
        { vendorName: "Dairy" },
        { vendorName: "Dairy" },
        { vendorName: "Produce" },
      ]),
    ).toEqual(["Dairy", "Produce"]);
  });
});
