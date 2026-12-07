import { type GuideItem, UNITS, round6 } from "./order";

// Names are trimmed, and matched ignoring case as the lower(name) unique
// indexes on vendor, guide_item and count_line in db/schema.ts compare them;
// units are matched the same way, since a unit spelled with other capitals is
// the same unit.
// The names, units, sections and vendor names these return are trimmed, and a
// blank section is null, as those tables' trimmed checks require.
export const key = (name: string) => name.trim().toLowerCase();

// The count sheet's pages as one list, one line per item in the sheet's
// order: page, then line. A row with no quantity is a blank line, which is
// not counted, and is dropped, as is a row with no name. An item on more than
// one line, on one page or several, is summed into its first counted line,
// which keeps that line's position, section and unit. position counts from 0.
// The sum is rounded to 6 places, so float noise from fractional counts
// (0.1 + 0.2 = 0.30000000000000004) isn't saved and shown as the count.
export function mergePages(
  pages: {
    name: string;
    unit?: string;
    section?: string;
    quantity: number | null;
  }[][],
) {
  const lines = new Map<
    string,
    {
      name: string;
      unit?: string;
      section: string | null;
      quantity: number;
      position: number;
    }
  >();
  for (const row of pages.flat()) {
    const name = row.name.trim();
    if (row.quantity === null || name === "") continue;
    const line = lines.get(key(name));
    if (line) {
      line.quantity = round6(line.quantity + row.quantity);
      continue;
    }
    lines.set(key(name), {
      name,
      unit: row.unit?.trim() || undefined,
      section: row.section?.trim() || null,
      quantity: row.quantity,
      position: lines.size,
    });
  }
  return [...lines.values()];
}

// Pairs each sheet row with its order guide item by exact name, in the rows'
// order. A match takes the guide's id, name and unit, since a count line
// copies its item's. A row whose name isn't in the guide comes back with
// guideItemId null, a new name for the chef to fix, add to the guide or
// remove.
export function matchCountRows<T extends { name: string; unit?: string }>(
  rows: T[],
  guide: Pick<GuideItem, "id" | "name" | "unit">[],
) {
  const items = new Map(guide.map((item) => [key(item.name), item]));
  return rows.map((row) => {
    const item = items.get(key(row.name));
    return item
      ? { ...row, guideItemId: item.id, name: item.name, unit: item.unit }
      : {
          ...row,
          name: row.name.trim(),
          unit: row.unit?.trim() || undefined,
          guideItemId: null,
        };
  });
}

// An imported order guide against the current one, by exact name. A new name
// is added with the import's par. A name already in the guide is updated when
// its unit or vendor differs, ignoring case, and keeps its own name and par,
// and its unit's spelling when only the case differs. A guide item the import
// doesn't list is left as it is. A name the import repeats is taken from its
// first row, and a row with a blank name is dropped. Every row must have a
// unit and a vendor: a blank one comes back as "", which guide_item's and
// vendor's checks reject.
//
// Units and vendors come back spelled as they will be saved. A unit in UNITS
// is spelled as UNITS has it. A vendor is spelled as the guide has it, or else
// as the import first spells it, so a vendor named twice ignoring case is
// added once. Callers still find or add a vendor by its name ignoring case.
export function mergeOrderGuide<T extends GuideItem>(
  guide: T[],
  imported: Omit<GuideItem, "id">[],
) {
  const items = new Map(guide.map((item) => [key(item.name), item]));
  const vendors = new Map(
    guide.map((item) => [key(item.vendorName), item.vendorName]),
  );
  const seen = new Set<string>();
  const added: Omit<GuideItem, "id">[] = [];
  const updated: T[] = [];
  const unchanged: T[] = [];
  for (const row of imported) {
    const name = row.name.trim();
    if (name === "" || seen.has(key(name))) continue;
    seen.add(key(name));
    const unit = Object.hasOwn(UNITS, key(row.unit))
      ? key(row.unit)
      : row.unit.trim();
    let vendorName = vendors.get(key(row.vendorName));
    if (vendorName === undefined) {
      vendorName = row.vendorName.trim();
      vendors.set(key(vendorName), vendorName);
    }
    const item = items.get(key(name));
    if (!item) {
      added.push({ name, unit, vendorName, par: row.par });
      continue;
    }
    const sameUnit = key(item.unit) === key(unit);
    if (!sameUnit || key(item.vendorName) !== key(vendorName)) {
      updated.push({ ...item, unit: sameUnit ? item.unit : unit, vendorName });
    } else {
      unchanged.push(item);
    }
  }
  return { added, updated, unchanged };
}

// Rows read from the count's pages, as matchCountRows gives them, against
// the count's lines. A row for an item the count already has, by guide item
// or by name ignoring case, is summed into that line, which keeps its place;
// the rest are appended after the last line in the rows' order.
export function mergeIntoCount<
  T extends { name: string; guideItemId: number | null; quantity: number },
>(
  lines: {
    id: number;
    guideItemId: number | null;
    name: string;
    quantity: number;
    position: number;
  }[],
  rows: T[],
) {
  const byItem = new Map(
    lines.flatMap((line) =>
      line.guideItemId === null ? [] : [[line.guideItemId, line]],
    ),
  );
  const byName = new Map(lines.map((line) => [key(line.name), line]));
  const sums = new Map<number, number>();
  const inserts: (T & { position: number })[] = [];
  let next = Math.max(-1, ...lines.map((line) => line.position)) + 1;
  for (const row of rows) {
    const line =
      (row.guideItemId !== null && byItem.get(row.guideItemId)) ||
      byName.get(key(row.name));
    if (!line) {
      inserts.push({ ...row, position: next++ });
      continue;
    }
    sums.set(
      line.id,
      round6((sums.get(line.id) ?? line.quantity) + row.quantity),
    );
  }
  return {
    updates: [...sums].map(([id, quantity]) => ({ id, quantity })),
    inserts,
  };
}
