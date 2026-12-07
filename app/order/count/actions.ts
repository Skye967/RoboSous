"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { put } from "@vercel/blob";
import { and, eq, max, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { type Transaction, db } from "@/db";
import { countLine, guideItem, inventoryCount, orderLine } from "@/db/schema";
import { businessDate, isLocked } from "@/lib/business-date";
import { uniqueViolation } from "@/lib/db-errors";
import {
  MAX_PAGES,
  MAX_PAGE_BYTES,
  MAX_PAGE_MB,
  PAGE_TYPES,
  type PageType,
  buildOrderList,
  round6,
  unreadPages,
} from "@/lib/order";
import { matchCountRows, mergeIntoCount, mergePages } from "@/lib/order-merge";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { guideItems } from "../guide/guide";
import { id, inputSchema, vendorNamed, writeGuideItem } from "../guide/write";
import { dayCount, drop } from "./count";
import { loadPage, readPage } from "./read";

const page = z.object({
  date: z.iso.date(),
  // Made by the phone for each page it sends, so sending the same page again
  // writes the same blob rather than a second page.
  id: z.uuid(),
  file: z
    .file()
    .max(MAX_PAGE_BYTES)
    .mime(Object.keys(PAGE_TYPES) as PageType[]),
});
const retake = page.extend({ old: z.url() });
const remove = z.object({ date: z.iso.date(), url: z.url() });
const read = z.object({ date: z.iso.date() });

// final: sending the page again can't save it.
type Problem = { error: string; final?: true };
type Result = Problem | null;

const PROBLEM = {
  file: {
    error: `Only a photo or a PDF under ${MAX_PAGE_MB} MB can be added.`,
    final: true,
  },
  locked: { error: "This day is locked.", final: true },
  outdated: {
    error: "This page is out of date. Go back to Today.",
    final: true,
  },
  full: { error: `A count can have up to ${MAX_PAGES} pages.`, final: true },
  gone: { error: "That page was already removed." },
  noPages: { error: "Add a page of your count sheet first.", final: true },
  submitted: { error: "Tonight's count is already submitted.", final: true },
  changed: {
    error: "Your pages changed while they were read. Read them again.",
    final: true,
  },
  lineGone: { error: "That line was already changed. Check the list again." },
  itemGone: { error: "That item is no longer in your order guide." },
  noLines: { error: "Add the items you counted first.", final: true },
  unread: { error: "Read the new pages on Take inventory first.", final: true },
  newNames: {
    error:
      "Pick an item, add to your order guide or remove each new name first.",
    final: true,
  },
  // A page picked on a screen still showing a day that ended at 4am. The
  // refusal refreshes the screen (dayProblem), so Retry sends today's date.
  newDay: {
    error: "It's a new day now. Tap Retry to add this page to today's count.",
  },
} as const;

// A page writes only to today's count; a day whose business date has passed
// is locked, and a page left open across 4am still sends its own date. A
// refusal refreshes the screen, so it shows the day it is now.
function dayProblem(date: string): Result {
  const now = new Date();
  let problem: Result = null;
  if (isLocked(date, now, TIME_ZONE)) problem = PROBLEM.locked;
  else if (date !== businessDate(now, TIME_ZONE)) problem = PROBLEM.outdated;
  if (problem) revalidatePath("/order", "layout");
  return problem;
}

// A zod failure on the file is the chef's to fix; any other field comes from
// the screen, so it gets the action's own message.
function parseProblem(error: z.ZodError, message: string): Problem {
  return error.issues.some((issue) => issue.path[0] === "file")
    ? PROBLEM.file
    : { error: message, final: true };
}

// The page was retaken or removed since the screen showed it, so the screen
// is refreshed to show what the count holds now.
function goneNow() {
  revalidatePath("/order", "layout");
  return PROBLEM.gone;
}

// Tonight's count is gone or has no pages since the screen showed it, such as
// after a reset, so the screen is refreshed.
function noPagesNow() {
  revalidatePath("/order", "layout");
  return PROBLEM.noPages;
}

// Tonight's count was submitted since the screen showed it, so the screen is
// refreshed, which opens its review.
function submittedNow() {
  revalidatePath("/order", "layout");
  return PROBLEM.submitted;
}

const NO_RESTAURANT = { error: "No restaurant yet.", final: true } as const;

// The page's blob path, named by its id, so a page sent again after a lost
// reply has the same one.
function pathOf(date: string, id: string, file: File) {
  return `counts/${date}/${id}.${PAGE_TYPES[file.type as PageType].extension}`;
}

function heldAt(photos: string[], path: string) {
  return photos.find((url) => new URL(url).pathname === `/${path}`);
}

// Saves the page at path. A page a count holds is never written again, as
// callers use the held url instead, so overwriting only replaces one a failed
// send left that no count holds.
async function store(path: string, file: File) {
  const { url } = await put(path, file, {
    access: "private",
    contentType: file.type,
    allowOverwrite: true,
  });
  return url;
}

// Changes the photos of the count for date through change, which returns the
// new list, the same list for nothing to change, or a refusal. The row is
// locked for update, so two changes at once apply one after the other and
// MAX_PAGES holds. create starts the day's count as a draft when there is
// none; without it, change sees no photos and nothing is written. A submitted
// count's pages are refused, as its order list is already built from its
// lines. Retaking or removing a page already read (read_photos) clears the
// count's lines, the chef's edits included, and read_photos, so the sheet is
// read again from the start; one not read yet, or an added page, leaves
// them.
async function changePhotos(
  restaurantId: number,
  date: string,
  create: boolean,
  change: (photos: string[]) => string[] | Result,
): Promise<Result> {
  return db.transaction(async (tx) => {
    if (create) {
      await tx
        .insert(inventoryCount)
        .values({ restaurantId, businessDate: date })
        .onConflictDoNothing();
    }
    const [count] = await dayCount(tx, restaurantId, date).for("update");
    if (count?.status === "submitted") return submittedNow();
    const before = count?.photos ?? [];
    const photos = change(before);
    if (!Array.isArray(photos)) return photos;
    if (count && photos !== before) {
      const restart = count.readPhotos.some((url) => !photos.includes(url));
      await tx
        .update(inventoryCount)
        .set({
          photos,
          ...(restart && { readPhotos: [] }),
          updatedAt: new Date(),
        })
        .where(eq(inventoryCount.id, count.id));
      if (restart) {
        await tx
          .delete(countLine)
          .where(eq(countLine.inventoryCountId, count.id));
      }
    }
    return null;
  });
}

// Adds a page of tonight's count sheet, a photo or PDF, after the pages
// saved, starting tonight's count if it is the first. A page sent again finds
// itself there and is left as it is. The page's blob url when saved.
export async function addPage(
  form: FormData,
): Promise<{ url: string } | Problem> {
  const parsed = page.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return parseProblem(parsed.error, "Couldn't add the page. Try again.");
  }
  const { date, id, file } = parsed.data;
  if (dayProblem(date)) return PROBLEM.newDay;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const path = pathOf(date, id, file);
    // Read without a lock, as one chef edits at a time; changePhotos reads
    // them again under its lock.
    const [count] = await dayCount(db, place.id, date);
    const photos = count?.photos ?? [];
    const held = heldAt(photos, path);
    // Refused before the upload; changePhotos checks again under its lock.
    if (count?.status === "submitted") return submittedNow();
    if (!held && photos.length >= MAX_PAGES) return PROBLEM.full;
    const url = held ?? (await store(path, file));
    const refused = await changePhotos(place.id, date, true, (photos) => {
      if (photos.includes(url)) return photos;
      if (photos.length >= MAX_PAGES) return PROBLEM.full;
      return [...photos, url];
    });
    if (refused) {
      // A held page is one a count already holds, so it stays in the store.
      if (!held) after(() => drop([url]));
      return refused;
    }
    revalidatePath("/order", "layout");
    return { url };
  } catch (error) {
    console.error("Adding a count page failed:", error);
    return { error: "Couldn't add the page. Try again." };
  }
}

// Replaces a saved page (old) with a new photo or PDF in its place, and
// deletes the old one from the store. A retake sent again finds its new page
// already there. Null when saved.
export async function retakePage(form: FormData): Promise<Result> {
  const parsed = retake.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return parseProblem(parsed.error, "Couldn't retake the page. Try again.");
  }
  const { date, id, file, old } = parsed.data;
  const problem = dayProblem(date);
  if (problem) return problem;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const path = pathOf(date, id, file);
    const [count] = await dayCount(db, place.id, date);
    const photos = count?.photos ?? [];
    const held = heldAt(photos, path);
    // Refused before the upload; changePhotos checks again under its lock.
    if (count?.status === "submitted") return submittedNow();
    if (!held && !photos.includes(old)) return goneNow();
    const url = held ?? (await store(path, file));
    let replaced = false;
    const refused = await changePhotos(place.id, date, false, (photos) => {
      if (photos.includes(url)) return photos;
      const at = photos.indexOf(old);
      if (at === -1) return goneNow();
      replaced = true;
      return photos.with(at, url);
    });
    if (refused) {
      if (!held) after(() => drop([url]));
      return refused;
    }
    if (replaced) after(() => drop([old]));
  } catch (error) {
    console.error("Retaking a count page failed:", error);
    return { error: "Couldn't retake the page. Try again." };
  }

  revalidatePath("/order", "layout");
  return null;
}

// Removes a saved page from tonight's count and deletes it from the store.
// One already gone is left as it is. Null when removed.
export async function removePage(
  input: z.input<typeof remove>,
): Promise<Result> {
  const parsed = remove.safeParse(input);
  if (!parsed.success) return { error: "Couldn't remove the page. Try again." };
  const { date, url } = parsed.data;
  const problem = dayProblem(date);
  if (problem) return problem;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    let removed = false;
    const refused = await changePhotos(place.id, date, false, (photos) => {
      if (!photos.includes(url)) return photos;
      removed = true;
      return photos.filter((photo) => photo !== url);
    });
    if (refused) return refused;
    if (removed) after(() => drop([url]));
  } catch (error) {
    console.error("Removing a count page failed:", error);
    return { error: "Couldn't remove the page. Try again." };
  }

  revalidatePath("/order", "layout");
  return null;
}

// Reads the pages of tonight's count sheet not read yet (read_photos), all at
// once, into the count's lines: one per counted item in the sheet's order, an
// item on several pages summed (mergePages), each matched to the order guide
// by name (matchCountRows), and summed into a line the count already has or
// added after its lines (mergeIntoCount), so the chef's edits stay. Every
// page tried is then read (read_photos), one that couldn't be read too: the
// chef may have added its items by hand, so reading it again would count
// them twice; a retake of it starts the sheet over (changePhotos). So a later
// read only takes pages added since, and an item summed into a line the chef
// added is on one of those. unreadable and read hold the numbers of the
// pages tried that couldn't and could be read; unreadable's items are left
// out. lines is how many lines the count has.
// A page whose photo is missing from the store, or a PDF the API refuses, is
// named for the chef to retake or remove. Any other Blob, network or API
// failure fails the whole read with Try again rather than blaming a page;
// claude.ts's client retries what can pass.
export async function readSheet(
  input: z.input<typeof read>,
): Promise<{ unreadable: number[]; read: number[]; lines: number } | Problem> {
  const parsed = read.safeParse(input);
  if (!parsed.success) return { error: "Couldn't read the sheet. Try again." };
  const { date } = parsed.data;
  const problem = dayProblem(date);
  if (problem) return problem;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const [count] = await dayCount(db, place.id, date);
    if (!count || count.photos.length === 0) return noPagesNow();
    if (count.status === "submitted") return submittedNow();
    const unread = unreadPages(count.photos, count.readPhotos);

    // Every page is loaded before any is read, so a missing one is named
    // without paying for the others' reads.
    const files = await Promise.all(unread.map(loadPage));
    const missing = files.indexOf(null);
    if (missing !== -1) {
      return {
        error: `Page ${count.photos.indexOf(unread[missing]) + 1} is missing. Retake or remove it, then read again.`,
        final: true,
      };
    }
    // Aborted as soon as the reads settle: when a page throws, the read has
    // failed, so the other pages stop rather than run on.
    const reading = new AbortController();
    const pages = await Promise.all(
      files
        .filter((file) => file !== null)
        .map((file) => readPage(file, reading.signal)),
    ).finally(() => reading.abort());
    // Reading can take minutes, so the day may have ended meanwhile.
    const late = dayProblem(date);
    if (late) return late;
    const pageOf = (url: string) => count.photos.indexOf(url) + 1;
    const unreadable = unread.filter((_, i) => pages[i] === null).map(pageOf);
    const readFine = unread.filter((_, i) => pages[i] !== null).map(pageOf);
    const merged = mergePages(pages.filter((rows) => rows !== null));

    const saved = await db.transaction(
      async (tx): Promise<number | Problem> => {
        // Locked so a submit or a page change can't land between the checks
        // and the write.
        const [now] = await dayCount(tx, place.id, date).for("update");
        if (!now) return noPagesNow();
        if (now.status !== "draft") return submittedNow();
        // A page retaken or removed while the sheet was read; these lines
        // would be from the old photos.
        if (
          !sameList(now.photos, count.photos) ||
          !sameList(now.readPhotos, count.readPhotos)
        ) {
          revalidatePath("/order", "layout");
          return PROBLEM.changed;
        }
        const lines = await tx
          .select({
            id: countLine.id,
            guideItemId: countLine.guideItemId,
            name: countLine.name,
            quantity: countLine.quantity,
            position: countLine.position,
          })
          .from(countLine)
          .where(eq(countLine.inventoryCountId, now.id));
        const { updates, inserts } = mergeIntoCount(
          lines,
          matchCountRows(merged, await guideItems(tx, place.id)),
        );
        for (const { id, quantity } of updates) {
          await tx
            .update(countLine)
            .set({ quantity, updatedAt: new Date() })
            .where(eq(countLine.id, id));
        }
        if (inserts.length > 0) {
          await tx.insert(countLine).values(
            inserts.map((line) => ({
              inventoryCountId: now.id,
              guideItemId: line.guideItemId,
              name: line.name,
              // count_line.unit can't be blank. A matched line has the guide's
              // unit; a new name with none written gets one until review
              // resolves the name.
              unit: line.unit ?? "each",
              quantity: line.quantity,
              section: line.section,
              position: line.position,
            })),
          );
        }
        await tx
          .update(inventoryCount)
          .set({
            readPhotos: now.photos,
            updatedAt: new Date(),
          })
          .where(eq(inventoryCount.id, now.id));
        return lines.length + inserts.length;
      },
    );
    if (typeof saved !== "number") return saved;
    revalidatePath("/order", "layout");
    return { unreadable, read: readFine, lines: saved };
  } catch (error) {
    console.error("Reading the count sheet failed:", error);
    return { error: "Couldn't read the sheet. Try again." };
  }
}

function sameList(a: string[], b: string[]) {
  return a.length === b.length && a.every((url, i) => url === b[i]);
}

// Rounded on the phone (round6), as mergePages rounds sums. Not capped, as
// count_line's quantity isn't, so a count read too high can still be lowered.
const quantity = z.number().min(0);
const quantityInput = z.object({ date: z.iso.date(), lineId: id, quantity });
const addInput = z.object({ date: z.iso.date(), itemId: id, quantity });
const pickInput = z.object({ date: z.iso.date(), lineId: id, itemId: id });
const lineInput = z.object({ date: z.iso.date(), lineId: id });
const toGuideInput = inputSchema
  .omit({ id: true })
  .extend({ date: z.iso.date(), lineId: id });

type Field = { error: string; field?: "name" } | null;

// Runs write on tonight's count, locked for update, while it is a draft:
// review edits stop once the order list is built from it. A refusal must be
// returned before the first write, since returning from the transaction
// commits it. unique maps a unique index a write broke to its refusal, and
// the screen is refreshed, as it may be behind the database; any other
// failure gives failed.
async function onDraft(
  date: string,
  failed: string,
  write: (
    tx: Transaction,
    count: {
      id: number;
      restaurantId: number;
      photos: string[];
      readPhotos: string[];
    },
  ) => Promise<Field | Problem>,
  unique?: (index: string) => Field | undefined,
): Promise<Field | Problem> {
  const problem = dayProblem(date);
  if (problem) return problem;
  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const result = await db.transaction(async (tx) => {
      const [count] = await dayCount(tx, place.id, date).for("update");
      if (!count) return noPagesNow();
      if (count.status !== "draft") return submittedNow();
      return write(tx, { ...count, restaurantId: place.id });
    });
    if (result) return result;
  } catch (error) {
    const index = uniqueViolation(error);
    const refused = typeof index === "string" ? unique?.(index) : undefined;
    if (refused) {
      revalidatePath("/order", "layout");
      return refused;
    }
    console.error(`${failed}:`, error);
    return { error: `${failed}. Try again.` };
  }
  revalidatePath("/order", "layout");
  return null;
}

// A line of the count, or undefined when it has gone since the screen showed
// it.
async function lineOf(tx: Transaction, countId: number, lineId: number) {
  const [line] = await tx
    .select({
      guideItemId: countLine.guideItemId,
      name: countLine.name,
      quantity: countLine.quantity,
    })
    .from(countLine)
    .where(
      and(eq(countLine.id, lineId), eq(countLine.inventoryCountId, countId)),
    );
  return line;
}

// A guide item of the restaurant, or undefined when it was deleted.
async function itemOf(tx: Transaction, restaurantId: number, itemId: number) {
  const [item] = await tx
    .select({ id: guideItem.id, name: guideItem.name, unit: guideItem.unit })
    .from(guideItem)
    .where(
      and(eq(guideItem.id, itemId), eq(guideItem.restaurantId, restaurantId)),
    );
  return item;
}

// A line or item the screen refers to has gone, so it is refreshed.
function lineGone() {
  revalidatePath("/order", "layout");
  return PROBLEM.lineGone;
}

function itemGone() {
  revalidatePath("/order", "layout");
  return PROBLEM.itemGone;
}

// Saves the chef's count of a line, from its steppers and partials, and marks
// it changed by the chef. Null when saved.
export async function saveQuantity(input: z.input<typeof quantityInput>) {
  const parsed = quantityInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't save. Try again." };
  const { date, lineId, quantity } = parsed.data;
  return onDraft(date, "Couldn't save", async (tx, count) => {
    const [saved] = await tx
      .update(countLine)
      .set({ quantity, changedByChef: true, updatedAt: new Date() })
      .where(
        and(eq(countLine.id, lineId), eq(countLine.inventoryCountId, count.id)),
      )
      .returning({ id: countLine.id });
    return saved ? null : lineGone();
  });
}

// Adds a guide item the sheet doesn't have, such as one on a page that
// couldn't be read, after the count's lines. Review offers only items not
// counted yet; an item the count already has, sent from a stale screen, is
// refused by count_line's unique keys. Null when added.
export async function addLine(input: z.input<typeof addInput>) {
  const parsed = addInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't add the item. Try again." };
  const { date, itemId, quantity } = parsed.data;
  return onDraft(
    date,
    "Couldn't add the item",
    async (tx, count) => {
      const item = await itemOf(tx, count.restaurantId, itemId);
      if (!item) return itemGone();
      const [last] = await tx
        .select({ position: max(countLine.position) })
        .from(countLine)
        .where(eq(countLine.inventoryCountId, count.id));
      await tx.insert(countLine).values({
        inventoryCountId: count.id,
        guideItemId: item.id,
        name: item.name,
        unit: item.unit,
        quantity,
        position: (last?.position ?? -1) + 1,
        addedByChef: true,
      });
      return null;
    },
    () => ({ error: "That item is already on your count." }),
  );
}

// Pick item: a name not in the order guide, read wrong, becomes the guide
// item it should have been, taking its name and unit. If the count has that
// item already, the line is summed into it, as count_line requires, and
// removed. Null when saved.
export async function pickItem(input: z.input<typeof pickInput>) {
  const parsed = pickInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't save. Try again." };
  const { date, lineId, itemId } = parsed.data;
  return onDraft(date, "Couldn't save", async (tx, count) => {
    const line = await lineOf(tx, count.id, lineId);
    if (!line || line.guideItemId !== null) return lineGone();
    const item = await itemOf(tx, count.restaurantId, itemId);
    if (!item) return itemGone();
    const [other] = await tx
      .select({ id: countLine.id, quantity: countLine.quantity })
      .from(countLine)
      .where(
        and(
          eq(countLine.inventoryCountId, count.id),
          ne(countLine.id, lineId),
          or(
            eq(countLine.guideItemId, item.id),
            eq(sql`lower(${countLine.name})`, sql`lower(${item.name})`),
          ),
        ),
      );
    if (other) {
      await tx.delete(countLine).where(eq(countLine.id, lineId));
      await tx
        .update(countLine)
        .set({
          quantity: round6(other.quantity + line.quantity),
          changedByChef: true,
          updatedAt: new Date(),
        })
        .where(eq(countLine.id, other.id));
    } else {
      await tx
        .update(countLine)
        .set({
          guideItemId: item.id,
          name: item.name,
          unit: item.unit,
          updatedAt: new Date(),
        })
        .where(eq(countLine.id, lineId));
    }
    return null;
  });
}

// Add to order guide: a name not in the order guide is added to it under the
// name the chef gives it. The line is renamed first, as writeGuideItem links
// today's unlinked lines by the item's name (linesOf); both in one
// transaction. A name the guide has already is refused, since that is Pick
// item. Null when saved.
export async function addToGuide(input: z.input<typeof toGuideInput>) {
  const parsed = toGuideInput.safeParse(input);
  if (!parsed.success) return { error: "Check the item and try again." };
  const { date, lineId, name, vendor: vendorName, unit, par } = parsed.data;
  const taken: Field = {
    error: `There's already an item called ${name}. Use Pick item.`,
    field: "name",
  };
  return onDraft(
    date,
    "Couldn't save",
    async (tx, count) => {
      const line = await lineOf(tx, count.id, lineId);
      if (!line || line.guideItemId !== null) return lineGone();
      const [item] = await tx
        .select({ id: guideItem.id })
        .from(guideItem)
        .where(
          and(
            eq(guideItem.restaurantId, count.restaurantId),
            eq(sql`lower(${guideItem.name})`, sql`lower(${name})`),
          ),
        );
      if (item) return taken;
      if (line.name !== name) {
        await tx
          .update(countLine)
          .set({ name, updatedAt: new Date() })
          .where(eq(countLine.id, lineId));
      }
      const seller = await vendorNamed(tx, count.restaurantId, vendorName);
      await writeGuideItem(
        tx,
        count.restaurantId,
        count.id,
        undefined,
        seller,
        {
          name,
          unit,
          par,
        },
      );
      return null;
    },
    (index) =>
      index === "guide_item_name"
        ? taken
        : index === "count_line_name"
          ? {
              error: `Your count already has a line called ${name}.`,
              field: "name",
            }
          : undefined,
  );
}

// Remove: drops a line from the count, such as a name not in the order guide
// that isn't an item. Null when removed.
export async function removeLine(input: z.input<typeof lineInput>) {
  const parsed = lineInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't remove it. Try again." };
  const { date, lineId } = parsed.data;
  return onDraft(date, "Couldn't remove it", async (tx, count) => {
    const [removed] = await tx
      .delete(countLine)
      .where(
        and(eq(countLine.id, lineId), eq(countLine.inventoryCountId, count.id)),
      )
      .returning({ id: countLine.id });
    return removed ? null : lineGone();
  });
}

// Submits tonight's count and builds its order list (buildOrderList): one
// line per counted guide item, grouped by vendor. Refused while a page isn't
// read yet or a name not in the order guide is left, as both would leave
// items off the order list. A count already submitted is left as it is. Null
// when submitted; the phone then opens the order list.
export async function submitCount(input: z.input<typeof read>) {
  const parsed = read.safeParse(input);
  if (!parsed.success) return { error: "Couldn't submit. Try again." };
  const { date } = parsed.data;
  const result = await onDraft(date, "Couldn't submit", async (tx, count) => {
    if (unreadPages(count.photos, count.readPhotos).length > 0) {
      return PROBLEM.unread;
    }
    const lines = await tx
      .select({
        name: countLine.name,
        quantity: countLine.quantity,
        guideItemId: countLine.guideItemId,
      })
      .from(countLine)
      .where(eq(countLine.inventoryCountId, count.id));
    if (lines.length === 0) return PROBLEM.noLines;
    if (lines.some((line) => line.guideItemId === null)) {
      return PROBLEM.newNames;
    }
    const { vendors } = buildOrderList(
      await guideItems(tx, count.restaurantId),
      lines,
    );
    const ordered = vendors.flatMap((v) => v.lines);
    if (ordered.length > 0) {
      await tx
        .insert(orderLine)
        .values(
          ordered.map((line) => ({ inventoryCountId: count.id, ...line })),
        );
    }
    await tx
      .update(inventoryCount)
      .set({ status: "submitted", updatedAt: new Date() })
      .where(eq(inventoryCount.id, count.id));
    return null;
  });
  return result === PROBLEM.submitted ? null : result;
}
