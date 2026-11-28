import { type Row, cell, headerName, isBlank } from "./csv";
import { type GuideItem, MAX_TEXT, PAR_LIMIT } from "./order";

// An order guide export read into guide items, through the columns the chef
// confirms. The guide's columns are name, vendor and unit, each required on
// every row, and par, which may be left out or blank.

// The most rows an import takes. The items go to importGuide in one Server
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
    const line = i + 2;
    if (isBlank(row)) continue;
    const name = cell(row, columns.name);
    const vendorName = cell(row, columns.vendor);
    const unit = cell(row, columns.unit);
    for (const [label, value] of [
      ["name", name],
      ["vendor", vendorName],
      ["unit", unit],
    ]) {
      if (value === "") return { error: `Row ${line}: the ${label} is blank.` };
      if (value.length > MAX_TEXT) {
        return {
          error: `Row ${line}: the ${label} is over ${MAX_TEXT} characters.`,
        };
      }
    }
    const parText = cell(row, columns.par ?? undefined);
    const par = parText === "" ? null : decimal(parText);
    if (par !== null && !(par < PAR_LIMIT)) {
      return {
        error: `Row ${line}: par must be a number from 0 to ${PAR_LIMIT - 1}.`,
      };
    }
    items.push({ name, vendorName, unit, par });
  }
  if (items.length === 0) return { error: "The file has no items." };
  if (items.length > MAX_ROWS) {
    return { error: `The file has more than ${MAX_ROWS} items.` };
  }
  return { items };
}
