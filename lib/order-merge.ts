import type { GuideItem } from "./order";

// Names are trimmed, and matched ignoring case as the lower(name) unique
// indexes on vendor, guide_item and count_line in db/schema.ts compare them.
// The names, units, sections and vendor names these return are trimmed, and a
// blank section is null, as those tables' trimmed checks require.
const key = (name: string) => name.trim().toLowerCase();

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
      line.quantity = Math.round((line.quantity + row.quantity) * 1e6) / 1e6;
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
// its unit or vendor differs, vendors ignoring case as vendor's unique index
// does, and keeps its own name and par. A guide item the import doesn't list
// is left as it is. A name the import repeats is taken from its first row,
// and a row with a blank name is dropped. Every row must have a unit and a
// vendor: a blank one comes back as "", which guide_item's and vendor's
// checks reject. Vendor names come back as the import spells them, so callers
// find or create a vendor by its name ignoring case.
export function mergeOrderGuide(
  guide: GuideItem[],
  imported: Omit<GuideItem, "id">[],
) {
  const items = new Map(guide.map((item) => [key(item.name), item]));
  const seen = new Set<string>();
  const added: Omit<GuideItem, "id">[] = [];
  const updated: GuideItem[] = [];
  const unchanged: GuideItem[] = [];
  for (const row of imported) {
    const name = row.name.trim();
    if (name === "" || seen.has(key(name))) continue;
    seen.add(key(name));
    const unit = row.unit.trim();
    const vendorName = row.vendorName.trim();
    const item = items.get(key(name));
    if (!item) {
      added.push({ name, unit, vendorName, par: row.par });
    } else if (item.unit !== unit || key(item.vendorName) !== key(vendorName)) {
      updated.push({ ...item, unit, vendorName });
    } else {
      unchanged.push(item);
    }
  }
  return { added, updated, unchanged };
}
