// The app's order amount for an item: what brings count back up to par, in
// whole units of the item. null without a par, where the chef sets the amount.
export function orderAmount(par: number | null, count: number): number | null {
  if (par === null) return null;
  // Rounded to 6 places first, so float noise from fractional pars
  // (2.2 − 1.2 = 1.0000000000000002) doesn't push an exact amount up a unit.
  const short = round6(par - count);
  return Math.max(0, Math.ceil(short));
}

// A guide item's bounds. Par is in the item's unit and held under PAR_LIMIT,
// as guide_item_par in db/schema.ts does; the database doesn't limit the
// text, so MAX_TEXT is held by the app.
export const MAX_TEXT = 80;
export const PAR_LIMIT = 1000000;

// A count sheet's pages, and an imported order guide's PDF or photo. Each
// photo or PDF is held under MAX_PAGE_BYTES, which leaves room for the rest of
// the upload within serverActions.bodySizeLimit in next.config.ts and
// Vercel's 4.5 MB request limit. A count holds up to MAX_PAGES.
export const MAX_PAGE_MB = 4;
export const MAX_PAGE_BYTES = MAX_PAGE_MB * 1_000_000;
export const MAX_PAGES = 10;

// The file types a page or an imported guide can be: the phone redraws every
// photo as a JPEG before sending it. Each has a stored page's extension and
// the content block the Claude API is sent it as.
export const PAGE_TYPES = {
  "image/jpeg": { extension: "jpg", block: "image" },
  "application/pdf": { extension: "pdf", block: "document" },
} as const;
export type PageType = keyof typeof PAGE_TYPES;

// Rounded to 6 places, so float noise from fractional amounts
// (0.1 + 0.2 = 0.30000000000000004) isn't shown or saved.
export const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

// A count's pages not read into its lines yet: those not in read_photos
// (inventoryCount in db/schema.ts).
export function unreadPages(photos: string[], read: string[]) {
  return photos.filter((url) => !read.includes(url));
}

// The units a chef picks from, with their plural; mirrors GuideRow's unit in
// db/demo.ts. An item can have another unit, such as an imported one, which
// reads the same for one or several.
export const UNITS: Record<string, string> = {
  case: "cases",
  lb: "lb",
  each: "each",
  bunch: "bunches",
  bag: "bags",
  jar: "jars",
  jug: "jugs",
};

// The unit's name for an amount of it: one or less reads singular, and 0
// plural. A unit not in UNITS reads the same either way.
export function unitWord(unit: string, n: number) {
  return (n === 0 || n > 1) && Object.hasOwn(UNITS, unit) ? UNITS[unit] : unit;
}

export type GuideItem = {
  id: number;
  name: string;
  unit: string;
  vendorName: string;
  par: number | null;
};

// A new order list from a submitted count: one line per counted guide item,
// at or above par too with an amount of 0, in the order the guide comes in.
// A guide item with no count line wasn't counted and gets no line. Count
// lines pair with guide items on lower(name), as recalcOrderList pairs lines
// with count lines (orderLine in db/schema.ts). A count line whose name isn't
// in the guide (its item was deleted) gets no line.
export function buildOrderList(
  guide: GuideItem[],
  countLines: { name: string; quantity: number }[],
) {
  const counts = new Map(
    countLines.map((l) => [l.name.toLowerCase(), l.quantity]),
  );
  return guide.flatMap((item) => {
    const count = counts.get(item.name.toLowerCase());
    if (count === undefined) return [];
    return {
      guideItemId: item.id,
      name: item.name,
      unit: item.unit,
      vendorName: item.vendorName,
      par: item.par,
      amountApp: orderAmount(item.par, count),
    };
  });
}

// The saved order lines against the count as it is now, after an edit. Each
// line pairs with its count line on lower(name), as on orderLine in
// db/schema.ts, and amountApp is recalculated from the line's own par; a line
// whose item is no longer counted keeps its place with amountApp null.
// amountChef stays. count is the item's count now, null when it isn't counted. countChanged
// marks a chef amount set against a different count than now, only where the
// app has an amount to offer instead: the note's "app now says N", and what
// Reset to app goes back to. A line with no par or no longer counted isn't
// flagged.
export function recalcOrderList<
  T extends {
    name: string;
    par: number | null;
    amountChef: number | null;
    countAtEdit: number | null;
  },
>(lines: T[], countLines: { name: string; quantity: number }[]) {
  const counts = new Map(
    countLines.map((l) => [l.name.toLowerCase(), l.quantity]),
  );
  return lines.map((line) => {
    const count = counts.get(line.name.toLowerCase()) ?? null;
    const amountApp = count === null ? null : orderAmount(line.par, count);
    return {
      ...line,
      count,
      amountApp,
      countChanged:
        line.amountChef !== null &&
        amountApp !== null &&
        line.countAtEdit !== count,
    };
  });
}

// The saved order list in bands, one per vendor: the chef's vendor for the
// day when set, else the guide's, ignoring case, as orderLine in
// db/schema.ts groups lines, headed as its first line spells it. Bands and
// lines keep the order lines come in, so the caller's query sets it. A line
// at par the chef hasn't given an amount has nothing to order and goes in
// atPar rather than rows; one the chef set to 0 stays a row. The band key's
// SQL twin is listVendor in app/order/count/count.ts; change them together.
export function vendorBands<
  T extends {
    vendorName: string;
    vendorNameChef: string | null;
    amountApp: number | null;
    amountChef: number | null;
  },
>(lines: T[]) {
  const bands = new Map<
    string,
    { vendorName: string; rows: T[]; atPar: T[] }
  >();
  for (const line of lines) {
    const vendorName = line.vendorNameChef ?? line.vendorName;
    const key = vendorName.toLowerCase();
    const band = bands.get(key) ?? { vendorName, rows: [], atPar: [] };
    const atPar = line.amountApp === 0 && line.amountChef === null;
    (atPar ? band.atPar : band.rows).push(line);
    bands.set(key, band);
  }
  return [...bands.values()];
}

// The vendors of guide's items, once each, in the order guideItems in
// app/order/guide/guide.ts gives them: by name ignoring case. A name can't
// repeat in another case, as vendor_name in db/schema.ts holds names unique
// ignoring case.
export function guideVendors(guide: { vendorName: string }[]) {
  return [...new Set(guide.map((item) => item.vendorName))];
}

// A day's order as History, the past day and order Today count it: the bands
// of vendorBands with rows, only vendor's (ignoring case) when given, and
// rows, how many rows they hold, as OrderList's header counts its items.
export function dayOrder<
  T extends {
    name: string;
    vendorName: string;
    vendorNameChef: string | null;
    par: number | null;
    amountChef: number | null;
    countAtEdit: number | null;
  },
>(
  lines: T[],
  countLines: { name: string; quantity: number }[],
  vendor?: string,
) {
  const bands = vendorBands(recalcOrderList(lines, countLines)).filter(
    (band) =>
      band.rows.length > 0 &&
      (!vendor || band.vendorName.toLowerCase() === vendor.toLowerCase()),
  );
  return { bands, rows: bands.reduce((n, band) => n + band.rows.length, 0) };
}

// A count's lines in a band per heading, in the order each first appears, as
// the sheet has it. A read line with no heading is under the last heading
// above it, as on a page that starts without repeating it; lines before any
// heading are a band with a null heading. Lines the chef added (addLine in
// app/order/count/actions.ts, which gives them no heading) come last, under
// Added by you.
export function sheetBands<
  T extends { section: string | null; addedByChef: boolean },
>(lines: T[]) {
  const groups = new Map<string, { heading: string | null; lines: T[] }>();
  let last: string | null = null;
  for (const line of lines.filter((l) => !l.addedByChef)) {
    last = line.section ?? last;
    const key = last ?? "";
    const group = groups.get(key) ?? { heading: last, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  const added = lines.filter((l) => l.addedByChef);
  const bands = [...groups.values()];
  if (added.length > 0) bands.push({ heading: "Added by you", lines: added });
  return bands;
}

// Each of a count's lines' line in the last saved count, by the line's id,
// for those that have one. A line pairs with the last count's line for the
// same guide item, as a guide rename renames only that day's lines; else
// with the one of its name, ignoring case, if that one isn't linked to an
// item, or this line isn't and no line of the count is linked to that one's
// item (it is then paired by item already). A count holds one line per
// guide item and one per name ignoring case (countLine's unique keys in
// db/schema.ts), so no last line pairs twice.
export function lastCounts<
  T extends { id: number; name: string; guideItemId: number | null },
  L extends { name: string; guideItemId: number | null },
>(lines: T[], lastLines: L[]) {
  const byItem = new Map(
    lastLines.flatMap((l) =>
      l.guideItemId === null ? [] : [[l.guideItemId, l] as const],
    ),
  );
  const byName = new Map(lastLines.map((l) => [l.name.toLowerCase(), l]));
  const dayItems = new Set(lines.flatMap((l) => l.guideItemId ?? []));
  const pairs = new Map<number, L>();
  for (const line of lines) {
    const item =
      line.guideItemId === null ? undefined : byItem.get(line.guideItemId);
    const named = byName.get(line.name.toLowerCase());
    const last =
      item ??
      (named &&
      (named.guideItemId === null ||
        (line.guideItemId === null && !dayItems.has(named.guideItemId)))
        ? named
        : undefined);
    if (last) pairs.set(line.id, last);
  }
  return pairs;
}
