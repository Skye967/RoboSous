import { describe, expect, it } from "vitest";
import {
  matchCountRows,
  mergeIntoCount,
  mergeOrderGuide,
  mergePages,
} from "./order-merge";

describe("mergePages", () => {
  it("keeps the sheet's order across pages, with each line's heading", () => {
    const lines = mergePages([
      [
        {
          name: "Heavy cream",
          unit: " case ",
          section: "Walk-in",
          quantity: 1,
        },
        { name: "Lemons", section: "Walk-in", quantity: 2 },
        { name: "Flour", section: "Dry storage", quantity: 0 },
      ],
      [{ name: "Thyme", quantity: 3 }],
    ]);
    expect(lines).toEqual([
      {
        name: "Heavy cream",
        unit: "case",
        section: "Walk-in",
        quantity: 1,
        position: 0,
      },
      { name: "Lemons", section: "Walk-in", quantity: 2, position: 1 },
      { name: "Flour", section: "Dry storage", quantity: 0, position: 2 },
      { name: "Thyme", section: null, quantity: 3, position: 3 },
    ]);
  });

  it("sums an item on two pages into its first line", () => {
    const lines = mergePages([
      [
        { name: "Burrata", unit: "each", section: "Walk-in", quantity: 0.1 },
        { name: "Lemons", quantity: 1 },
      ],
      [{ name: " burrata ", section: "Line", quantity: 0.2 }],
    ]);
    expect(lines).toEqual([
      {
        name: "Burrata",
        unit: "each",
        section: "Walk-in",
        quantity: 0.3,
        position: 0,
      },
      { name: "Lemons", section: null, quantity: 1, position: 1 },
    ]);
  });

  it("drops blank lines and keeps a count of 0", () => {
    const lines = mergePages([
      [
        { name: "Thyme", section: "Walk-in", quantity: null },
        { name: "  ", quantity: 2 },
        { name: "Lemons", section: " ", quantity: 0 },
      ],
      [{ name: "Thyme", section: "Line", quantity: 2 }],
    ]);
    expect(lines).toEqual([
      { name: "Lemons", section: null, quantity: 0, position: 0 },
      { name: "Thyme", section: "Line", quantity: 2, position: 1 },
    ]);
  });
});

describe("matchCountRows", () => {
  const guide = [
    { id: 1, name: "Heavy cream", unit: "case" },
    { id: 2, name: "Lemons", unit: "case" },
  ];

  it("matches exact names, trimmed and ignoring case, in the rows' order", () => {
    const rows = matchCountRows(
      [
        { name: "  LEMONS ", unit: "cs", quantity: 2, position: 0 },
        { name: "Heavy cream", quantity: 1, position: 1 },
      ],
      guide,
    );
    expect(rows).toEqual([
      {
        name: "Lemons",
        unit: "case",
        quantity: 2,
        position: 0,
        guideItemId: 2,
      },
      {
        name: "Heavy cream",
        unit: "case",
        quantity: 1,
        position: 1,
        guideItemId: 1,
      },
    ]);
  });

  it("returns the rest as new names", () => {
    const rows = matchCountRows(
      [
        { name: "Lemon", quantity: 2, position: 0 },
        { name: " Shallots ", unit: " lb ", quantity: 1, position: 1 },
      ],
      guide,
    );
    expect(rows).toEqual([
      { name: "Lemon", quantity: 2, position: 0, guideItemId: null },
      {
        name: "Shallots",
        unit: "lb",
        quantity: 1,
        position: 1,
        guideItemId: null,
      },
    ]);
  });
});

describe("mergeOrderGuide", () => {
  const guide = [
    { id: 1, name: "Heavy cream", unit: "case", vendorName: "Dairy", par: 2 },
    { id: 2, name: "Lemons", unit: "case", vendorName: "Produce", par: 1 },
    { id: 3, name: "Parmesan", unit: "lb", vendorName: "Dairy", par: null },
  ];

  it("sorts the import into new, updated and unchanged by exact name", () => {
    const merged = mergeOrderGuide(guide, [
      { name: "heavy cream", unit: " case ", vendorName: " DAIRY ", par: 5 },
      { name: "  ", unit: "lb", vendorName: "Produce", par: 1 },
      { name: "Lemons", unit: "each", vendorName: "Produce", par: 9 },
      { name: "Parmesan", unit: "lb", vendorName: "Broadline", par: 3 },
      { name: " Shallots ", unit: "lb", vendorName: "Produce", par: 2 },
      { name: "Thyme", unit: "bunch", vendorName: "Produce", par: null },
    ]);
    expect(merged).toEqual({
      added: [
        { name: "Shallots", unit: "lb", vendorName: "Produce", par: 2 },
        { name: "Thyme", unit: "bunch", vendorName: "Produce", par: null },
      ],
      updated: [
        { id: 2, name: "Lemons", unit: "each", vendorName: "Produce", par: 1 },
        {
          id: 3,
          name: "Parmesan",
          unit: "lb",
          vendorName: "Broadline",
          par: null,
        },
      ],
      unchanged: [guide[0]],
    });
  });

  it("takes a name the import repeats from its first row", () => {
    const merged = mergeOrderGuide(guide, [
      { name: "Shallots", unit: "lb", vendorName: "Produce", par: 2 },
      { name: "shallots", unit: "each", vendorName: "Dairy", par: 8 },
      { name: "Lemons", unit: "case", vendorName: "Produce", par: 1 },
      { name: "LEMONS", unit: "each", vendorName: "Produce", par: 1 },
    ]);
    expect(merged).toEqual({
      added: [{ name: "Shallots", unit: "lb", vendorName: "Produce", par: 2 }],
      updated: [],
      unchanged: [guide[1]],
    });
  });

  it("compares units ignoring case and keeps the guide's spelling", () => {
    const merged = mergeOrderGuide(guide, [
      { name: "Heavy cream", unit: "CASE", vendorName: "Dairy", par: 2 },
      { name: "Parmesan", unit: "LB", vendorName: "Broadline", par: null },
    ]);
    expect(merged).toEqual({
      added: [],
      updated: [{ ...guide[2], vendorName: "Broadline" }],
      unchanged: [guide[0]],
    });
  });

  it("spells a known unit as the guide's units do, and keeps any other", () => {
    const merged = mergeOrderGuide(guide, [
      { name: "Lemons", unit: "EACH", vendorName: "Produce", par: 1 },
      { name: "Shallots", unit: " Bag ", vendorName: "Produce", par: 2 },
      { name: "Olive oil", unit: "Tin", vendorName: "Produce", par: 1 },
    ]);
    expect(merged.added.map((item) => item.unit)).toEqual(["bag", "Tin"]);
    expect(merged.updated.map((item) => item.unit)).toEqual(["each"]);
  });

  it("spells a vendor as the guide does, or as the import first does", () => {
    const merged = mergeOrderGuide(guide, [
      { name: "Ricotta", unit: "jar", vendorName: "DAIRY", par: 2 },
      { name: "Ramps", unit: "lb", vendorName: " FORAGER CO ", par: 1 },
      { name: "Morels", unit: "lb", vendorName: "Forager Co", par: 1 },
      { name: "Parmesan", unit: "lb", vendorName: "forager co", par: null },
    ]);
    expect(merged.added.map((item) => item.vendorName)).toEqual([
      "Dairy",
      "FORAGER CO",
      "FORAGER CO",
    ]);
    expect(merged.updated.map((item) => item.vendorName)).toEqual([
      "FORAGER CO",
    ]);
  });
});

describe("mergeIntoCount", () => {
  const lines = [
    { id: 1, guideItemId: 10, name: "Heavy cream", quantity: 1, position: 0 },
    { id: 2, guideItemId: 11, name: "Lemons", quantity: 0.1, position: 1 },
    {
      id: 3,
      guideItemId: null,
      name: "Micro greens",
      quantity: 2,
      position: 4,
    },
  ];

  it("sums a row into the line with its guide item or name", () => {
    const { updates, inserts } = mergeIntoCount(lines, [
      { guideItemId: 10, name: "Heavy cream", quantity: 2 },
      { guideItemId: 11, name: "Lemons", quantity: 0.2 },
      { guideItemId: null, name: " micro GREENS", quantity: 1 },
    ]);
    expect(updates).toEqual([
      { id: 1, quantity: 3 },
      { id: 2, quantity: 0.3 },
      { id: 3, quantity: 3 },
    ]);
    expect(inserts).toEqual([]);
  });

  it("appends new rows after the last line, in the rows' order", () => {
    const { updates, inserts } = mergeIntoCount(lines, [
      { guideItemId: 12, name: "Thyme", quantity: 1 },
      { guideItemId: 10, name: "Heavy cream", quantity: 1 },
      { guideItemId: null, name: "Panko", quantity: 0 },
    ]);
    expect(updates).toEqual([{ id: 1, quantity: 2 }]);
    expect(inserts).toEqual([
      { guideItemId: 12, name: "Thyme", quantity: 1, position: 5 },
      { guideItemId: null, name: "Panko", quantity: 0, position: 6 },
    ]);
  });

  it("starts at 0 on a count with no lines", () => {
    const { updates, inserts } = mergeIntoCount(
      [],
      [{ guideItemId: 12, name: "Thyme", quantity: 1 }],
    );
    expect(updates).toEqual([]);
    expect(inserts).toEqual([
      { guideItemId: 12, name: "Thyme", quantity: 1, position: 0 },
    ]);
  });
});
