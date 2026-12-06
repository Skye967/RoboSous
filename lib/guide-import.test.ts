import { describe, expect, it } from "vitest";
import { readCsv } from "./csv";
import {
  type GuideColumns,
  type GuidePageRow,
  fileProblem,
  guessColumns,
  guidePageItems,
  readGuideRows,
} from "./guide-import";

const COLUMNS: GuideColumns = {
  name: "Item",
  vendor: "Vendor",
  unit: "Unit",
  par: "Par",
};

function parse(text: string) {
  const csv = readCsv(text);
  if ("error" in csv) throw new Error(csv.error);
  return csv;
}

function read(text: string, columns: Partial<GuideColumns> = COLUMNS) {
  return readGuideRows(parse(text).rows, columns);
}

describe("guessColumns", () => {
  it("finds each column by a name it goes by, ignoring case and spaces", () => {
    expect(
      guessColumns(["\uFEFFItem Name", " SUPPLIER ", "UOM", "Par level"]),
    ).toEqual({
      name: "\uFEFFItem Name",
      vendor: " SUPPLIER ",
      unit: "UOM",
      par: "Par level",
    });
  });

  it("leaves out a column it can't find", () => {
    expect(guessColumns(["Product", "Size", "Cost"])).toEqual({
      name: "Product",
    });
  });
});

describe("fileProblem", () => {
  it("refuses a file with fewer than 3 columns", () => {
    for (const text of ["", "Item,Vendor\nLemons,V\n"]) {
      const { headers, rows } = parse(text);
      expect(fileProblem(headers, rows)).toBe(
        "The file needs a column each for item name, vendor and unit.",
      );
    }
  });

  it("refuses a file with only blank rows", () => {
    const { headers, rows } = parse("Item,Vendor,Unit\n,,\n");
    expect(fileProblem(headers, rows)).toBe("The file has no items.");
  });

  it("takes a file with 3 columns and a row", () => {
    const { headers, rows } = parse("Item,Vendor,Unit\nLemons,V,case\n");
    expect(fileProblem(headers, rows)).toBeNull();
  });
});

describe("readGuideRows", () => {
  it("needs a column each for name, vendor and unit, and par is optional", () => {
    const text = "Item,Vendor,Unit\nThyme,V,bunch\n";
    expect(read(text, { name: "Item", unit: "Unit" })).toEqual({
      error: "Pick the vendor column.",
    });
    expect(
      read(text, { name: "Item", vendor: "Vendor", unit: "Unit" }),
    ).toEqual({
      items: [{ name: "Thyme", vendorName: "V", unit: "bunch", par: null }],
    });
  });

  it("refuses one header picked for two columns", () => {
    expect(
      read("Item,Vendor,Unit\nThyme,V,bunch\n", { ...COLUMNS, par: "Unit" }),
    ).toEqual({ error: "Pick a different column for each." });
  });

  it("reads rows in file order, trimmed, skipping blank ones", () => {
    expect(
      read(
        "Item,Vendor,Unit,Par\n Lemons ,Valley Produce, case ,2\n,,,\nParmesan,Hilltop Dairy,lb,\n",
      ),
    ).toEqual({
      items: [
        { name: "Lemons", vendorName: "Valley Produce", unit: "case", par: 2 },
        {
          name: "Parmesan",
          vendorName: "Hilltop Dairy",
          unit: "lb",
          par: null,
        },
      ],
    });
  });

  it("reads fractional pars, and none without a par column", () => {
    expect(read("Item,Vendor,Unit,Par\nThyme,V,bunch,1.5\n")).toEqual({
      items: [{ name: "Thyme", vendorName: "V", unit: "bunch", par: 1.5 }],
    });
    expect(
      read("Item,Vendor,Unit\nThyme,V,bunch\n", { ...COLUMNS, par: null }),
    ).toEqual({
      items: [{ name: "Thyme", vendorName: "V", unit: "bunch", par: null }],
    });
  });

  it("names the row of a blank required field", () => {
    expect(
      read("Item,Vendor,Unit,Par\nLemons,V,case,1\nThyme,,bunch,1\n"),
    ).toEqual({
      error: "Row 3: the vendor is blank.",
    });
    expect(read("Item,Vendor,Unit,Par\nLemons,V\n")).toEqual({
      error: "Row 2: the unit is blank.",
    });
  });

  it("refuses a field over 80 characters", () => {
    expect(read(`Item,Vendor,Unit,Par\n${"a".repeat(81)},V,case,1\n`)).toEqual({
      error: "Row 2: the name is over 80 characters.",
    });
  });

  it("refuses a par that isn't a plain number under 1000000", () => {
    for (const par of ["-1", "1e3", "0x10", "two", "1000000"]) {
      expect(read(`Item,Vendor,Unit,Par\nLemons,V,case,${par}\n`)).toEqual({
        error: "Row 2: par must be a number from 0 to 999999.",
      });
    }
  });

  it("refuses a file with no items or too many", () => {
    expect(read("Item,Vendor,Unit,Par\n,,,\n")).toEqual({
      error: "The file has no items.",
    });
    const rows = Array.from({ length: 1001 }, (_, i) => `Item ${i},V,case,1`);
    expect(read(`Item,Vendor,Unit,Par\n${rows.join("\n")}\n`)).toEqual({
      error: "The file has more than 1000 items.",
    });
  });
});

describe("guidePageItems", () => {
  const row = (r: Partial<GuidePageRow>): GuidePageRow => ({
    name: "Lemons",
    vendor: "Valley Produce",
    unit: "case",
    par: null,
    ...r,
  });
  const item = (name: string, unit = "case", par: number | null = null) => ({
    name,
    vendorName: "Valley Produce",
    unit,
    par,
  });
  const guide = [{ name: "Limes", vendorName: "Valley Produce" }];

  it("trims each field and keeps the rows' order and pars", () => {
    expect(
      guidePageItems(
        [
          row({ name: " Lemons ", vendor: " Valley Produce ", unit: " case " }),
          row({ name: "Kale", unit: "bunch", par: 4 }),
        ],
        [],
      ),
    ).toEqual({
      items: [item("Lemons"), item("Kale", "bunch", 4)],
      leftOut: [],
    });
  });

  it("leaves out a row without a name", () => {
    expect(guidePageItems([row({ name: " " }), row({})], [])).toEqual({
      items: [item("Lemons")],
      leftOut: [{ name: "A row with no name", problem: "the name is blank." }],
    });
  });

  it("gives a row with no vendor the one its name has later in the file", () => {
    expect(
      guidePageItems([row({ vendor: null }), row({ unit: "each" })], []),
    ).toEqual({
      items: [item("Lemons"), item("Lemons", "each")],
      leftOut: [],
    });
  });

  it("lists a row with no name even beside an item named like it", () => {
    expect(
      guidePageItems(
        [row({ name: " " }), row({ name: "A row with no name" })],
        [],
      ),
    ).toEqual({
      items: [item("A row with no name")],
      leftOut: [{ name: "A row with no name", problem: "the name is blank." }],
    });
  });

  it("lists a name left out twice once", () => {
    expect(
      guidePageItems(
        [
          row({}),
          row({ name: "Kale", unit: null }),
          row({ name: "kale ", unit: null }),
        ],
        [],
      ),
    ).toEqual({
      items: [item("Lemons")],
      leftOut: [{ name: "Kale", problem: "the unit is blank." }],
    });
  });

  it("keeps a repeated name's rows for mergeOrderGuide", () => {
    expect(
      guidePageItems(
        [
          row({ unit: null }),
          row({}),
          row({ name: "LEMONS", vendor: null }),
          row({ name: "lemons", unit: "each" }),
        ],
        [],
      ),
    ).toEqual({
      items: [item("Lemons"), item("LEMONS"), item("lemons", "each")],
      leftOut: [],
    });
  });

  it("gives a row with no vendor the guide's, by name ignoring case", () => {
    expect(
      guidePageItems([row({ name: "LIMES ", vendor: null })], guide),
    ).toEqual({ items: [item("LIMES")], leftOut: [] });
  });

  it("stops at a new item with no vendor, even with rows left out", () => {
    for (const vendor of [null, " "]) {
      expect(
        guidePageItems(
          [
            row({ name: "Kale", unit: null }),
            row({ name: "Shallots", vendor }),
          ],
          guide,
        ),
      ).toEqual({
        error:
          "Shallots: no vendor shown for it. Import a file or photo that shows each item's vendor.",
      });
    }
  });

  it("leaves out a row that fails a check, in order, and keeps the rest", () => {
    expect(
      guidePageItems(
        [
          row({ name: "Kale", unit: null }),
          row({}),
          row({ name: "a".repeat(81) }),
          row({ name: "Mint", par: -1 }),
          row({ name: "Sage", par: 1000000 }),
          // A misread line with no vendor or unit is left out, not a stop.
          row({ name: "Total", vendor: null, unit: null }),
        ],
        [],
      ),
    ).toEqual({
      items: [item("Lemons")],
      leftOut: [
        { name: "Kale", problem: "the unit is blank." },
        { name: "a".repeat(81), problem: "the name is over 80 characters." },
        { name: "Mint", problem: "par must be a number from 0 to 999999." },
        { name: "Sage", problem: "par must be a number from 0 to 999999." },
        { name: "Total", problem: "the unit is blank." },
      ],
    });
  });

  it("says nothing could be imported when every row is left out", () => {
    expect(
      guidePageItems(
        [row({ unit: null }), row({ name: "Kale", unit: " " })],
        [],
      ),
    ).toEqual({
      error:
        "No item in the file could be imported. Lemons: the unit is blank.",
    });
  });

  it("refuses no items or too many, counting only the items", () => {
    expect(guidePageItems([], [])).toEqual({
      error: "The file has no items.",
    });
    const rows = Array.from({ length: 1000 }, (_, i) =>
      row({ name: `Item ${i}` }),
    );
    expect(guidePageItems([...rows, row({ unit: null })], [])).toMatchObject({
      leftOut: [{ name: "Lemons" }],
    });
    expect(guidePageItems([...rows, row({})], [])).toEqual({
      error: "The file has more than 1000 items.",
    });
  });
});
