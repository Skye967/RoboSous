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
// at or above par too with an amount of 0, grouped by vendor. Vendors and
// their lines keep the order guide comes in, so the caller's query sets it. A
// guide item with no count line wasn't counted and gets no line; notCounted
// totals them. Count lines pair with guide items on lower(name), as
// recalcOrderList pairs lines with count lines (orderLine in db/schema.ts). A
// count line whose name isn't in the guide (its item was deleted) gets no
// line.
//
// This groups a fresh list only. The saved list, with the chef's vendor
// changes and added lines, groups under vendor_name_chef first (orderLine in
// db/schema.ts).
export function buildOrderList(
  guide: GuideItem[],
  countLines: { name: string; quantity: number }[],
) {
  const counts = new Map(
    countLines.map((l) => [l.name.toLowerCase(), l.quantity]),
  );
  const vendors = new Map<
    string,
    {
      guideItemId: number;
      name: string;
      unit: string;
      vendorName: string;
      par: number | null;
      amountApp: number | null;
    }[]
  >();
  let atPar = 0;
  let notCounted = 0;
  for (const item of guide) {
    const count = counts.get(item.name.toLowerCase());
    if (count === undefined) {
      notCounted++;
      continue;
    }
    const amountApp = orderAmount(item.par, count);
    if (amountApp === 0) atPar++;
    const lines = vendors.get(item.vendorName) ?? [];
    lines.push({
      guideItemId: item.id,
      name: item.name,
      unit: item.unit,
      vendorName: item.vendorName,
      par: item.par,
      amountApp,
    });
    vendors.set(item.vendorName, lines);
  }
  return {
    vendors: [...vendors].map(([vendorName, lines]) => ({ vendorName, lines })),
    atPar,
    notCounted,
  };
}

// The saved order lines against the count as it is now, after an edit. Each
// line pairs with its count line on lower(name), as on orderLine in
// db/schema.ts, and amountApp is recalculated from the line's own par; a line
// whose item is no longer counted keeps its place with amountApp null. Adding
// or dropping lines is the rebuild's job, not this. amountChef stays.
// countChanged marks a chef amount set against a different count than now,
// only where the app has an amount to offer instead: the note's "app now says
// N", and what Reset to app goes back to. A line with no par or no longer
// counted isn't flagged.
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
      amountApp,
      countChanged:
        line.amountChef !== null &&
        amountApp !== null &&
        line.countAtEdit !== count,
    };
  });
}
