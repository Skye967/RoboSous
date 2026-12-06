import { type Row, cell, headerName, isBlank } from "./csv";
import { type GuideItem, MAX_TEXT, PAR_LIMIT } from "./order";
import { key } from "./order-merge";

// An order guide read into guide items: a CSV export through the columns the
// chef confirms (readGuideRows), or the rows the model reads from a PDF or
// photo (guidePageItems). Each item needs a name, vendor and unit; par may be
// left out or blank.

// The most items an import takes; rows of a PDF or photo left out don't
// count. The items go to importGuide in one Server
// Action call, whose request body serverActions.bodySizeLimit caps in
// next.config.ts; a typical row is about 100 bytes of JSON, so this many fit
// with room to spare.
export const MAX_ROWS = 1000;

export type GuideColumns = {
  name: string;
  vendor: string;
  unit: string;
  par: string | null;
};

// The columns in the order Match columns shows them, with their labels.
export const COLUMNS: { key: keyof GuideColumns; label: string }[] = [
  { key: "name", label: "Item name" },
  { key: "vendor", label: "Vendor" },
  { key: "unit", label: "Unit" },
  { key: "par", label: "Par" },
];

// Headers that name each column, as headerName gives them.
const ALIASES: Record<keyof GuideColumns, string[]> = {
  name: ["name", "item", "item name", "description", "product"],
  vendor: ["vendor", "supplier", "distributor"],
  unit: ["unit", "uom"],
  par: ["par", "par level"],
};

// Each column's header as the file spells it, where one of its aliases is
// in the file; the chef picks the rest and confirms them all.
export function guessColumns(headers: string[]): Partial<GuideColumns> {
  const guess: Partial<GuideColumns> = {};
  for (const [column, names] of Object.entries(ALIASES)) {
    const header = headers.find((h) => names.includes(headerName(h)));
    if (header !== undefined) guess[column as keyof GuideColumns] = header;
  }
  return guess;
}

// Why a file can't be imported before its columns are matched: it needs a
// column each for name, vendor and unit, and a row with something in it.
export function fileProblem(headers: string[], rows: Row[]): string | null {
  if (headers.length < 3) {
    return "The file needs a column each for item name, vendor and unit.";
  }
  if (rows.every(isBlank)) return "The file has no items.";
  return null;
}

// A par as a file writes it: plain digits with an optional decimal part, not
// the signs, hex or exponent forms Number() also reads. NaN otherwise.
function decimal(text: string) {
  return /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

// The file's rows as guide items, in file order, or the first problem found.
// The chef's columns come first: name, vendor and unit each need one, and no
// header can be two columns; par's null is no par column. Blank rows are
// skipped; row numbers count the header, as a spreadsheet shows them. A name
// the file repeats is kept for mergeOrderGuide, which takes its first row.
export function readGuideRows(
  rows: Row[],
  picked: Partial<GuideColumns>,
): { items: Omit<GuideItem, "id">[] } | { error: string } {
  const columns = { par: null, ...picked };
  const missing = COLUMNS.find(
    ({ key }) => key !== "par" && columns[key] === undefined,
  );
  if (missing) {
    return { error: `Pick the ${missing.label.toLowerCase()} column.` };
  }
  const headers = Object.values(columns).filter((h) => typeof h === "string");
  if (new Set(headers).size < headers.length) {
    return { error: "Pick a different column for each." };
  }

  const items: Omit<GuideItem, "id">[] = [];
  for (const [i, row] of rows.entries()) {
    if (isBlank(row)) continue;
    const parText = cell(row, columns.par ?? undefined);
    const item = {
      name: cell(row, columns.name),
      vendorName: cell(row, columns.vendor),
      unit: cell(row, columns.unit),
      par: parText === "" ? null : decimal(parText),
    };
    const problem = itemProblem(item);
    if (problem) return { error: `Row ${i + 2}: ${problem}` };
    items.push(item);
  }
  return withinLimits(items);
}

// Why an item can't be imported: name, vendor and unit are each required and
// held to MAX_TEXT, and par, when there is one, to under PAR_LIMIT. NaN, a
// par that isn't a number, fails too.
function itemProblem({ name, vendorName, unit, par }: Omit<GuideItem, "id">) {
  for (const [label, value] of [
    ["name", name],
    ["vendor", vendorName],
    ["unit", unit],
  ]) {
    if (value === "") return `the ${label} is blank.`;
    if (value.length > MAX_TEXT) {
      return `the ${label} is over ${MAX_TEXT} characters.`;
    }
  }
  if (par !== null && !(par >= 0 && par < PAR_LIMIT)) {
    return `par must be a number from 0 to ${PAR_LIMIT - 1}.`;
  }
  return null;
}

// The items, unless there are none or more than an import takes.
function withinLimits(
  items: Omit<GuideItem, "id">[],
): { items: Omit<GuideItem, "id">[] } | { error: string } {
  if (items.length === 0) return { error: "The file has no items." };
  if (items.length > MAX_ROWS) {
    return { error: `The file has more than ${MAX_ROWS} items.` };
  }
  return { items };
}

// A row of an order guide as the model reads it from a PDF or photo.
export type GuidePageRow = {
  name: string;
  vendor: string | null;
  unit: string | null;
  par: number | null;
};

// A row read from a PDF or photo that couldn't be imported, and why.
export type LeftOut = { name: string; problem: string };

// The rows read from a PDF or photo as guide items, in their order. The chef
// can't correct what the model read, so a row that fails itemProblem, one
// without a name included, is left out and listed for the review rather than
// stopping the import. A photo of one page can have rows above the first
// vendor heading, which carry on from the page before: a row with no vendor
// takes the one another row of its name gives in the file, else the guide's,
// while a new item with neither stops the import. A name read twice is kept
// for mergeOrderGuide, which takes its first row; one left out is listed
// once, and not at all if another of its rows is imported.
export function guidePageItems(
  rows: GuidePageRow[],
  guide: Pick<GuideItem, "name" | "vendorName">[],
): { items: Omit<GuideItem, "id">[]; leftOut: LeftOut[] } | { error: string } {
  const vendors = new Map(guide.map((g) => [key(g.name), g.vendorName]));
  // Each name's first vendor in the file, ahead of the guide's.
  const fileVendors = new Map<string, string>();
  for (const row of rows) {
    const vendor = row.vendor?.trim();
    if (vendor && !fileVendors.has(key(row.name))) {
      fileVendors.set(key(row.name), vendor);
    }
  }
  const items: Omit<GuideItem, "id">[] = [];
  // With each name's key, "" for a row with no name.
  const leftOut: (LeftOut & { key: string })[] = [];
  // The names imported, and the names listed as left out, by key.
  const imported = new Set<string>();
  const listed = new Set<string>();
  for (const row of rows) {
    const name = row.name.trim();
    const item = {
      name,
      vendorName:
        row.vendor?.trim() ||
        fileVendors.get(key(name)) ||
        vendors.get(key(name)) ||
        "",
      unit: row.unit?.trim() ?? "",
      par: row.par,
    };
    // The vendor is checked last, so a line that fails another check, such
    // as a misread title above the first heading, is left out rather than
    // stopping the import.
    const problem = itemProblem({
      ...item,
      vendorName: item.vendorName || "-",
    });
    if (problem) {
      // Each row with no name is listed, as nothing shows they're the same.
      if (name === "" || !listed.has(key(name))) {
        leftOut.push({
          name: name || "A row with no name",
          problem,
          key: key(name),
        });
        listed.add(key(name));
      }
    } else if (item.vendorName === "") {
      return {
        error: `${name}: no vendor shown for it. Import a file or photo that shows each item's vendor.`,
      };
    } else {
      items.push(item);
      imported.add(key(name));
    }
  }
  if (items.length === 0 && leftOut.length > 0) {
    const [first] = leftOut;
    return {
      error: `No item in the file could be imported. ${first.name}: ${first.problem}`,
    };
  }
  const result = withinLimits(items);
  return "error" in result
    ? result
    : {
        ...result,
        leftOut: leftOut
          .filter((row) => !imported.has(row.key))
          .map(({ name, problem }) => ({ name, problem })),
      };
}
