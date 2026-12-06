"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { del, put } from "@vercel/blob";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { countLine, inventoryCount } from "@/db/schema";
import { businessDate, isLocked } from "@/lib/business-date";
import {
  MAX_PAGES,
  MAX_PAGE_BYTES,
  MAX_PAGE_MB,
  PAGE_TYPES,
  type PageType,
} from "@/lib/order";
import { matchCountRows, mergePages } from "@/lib/order-merge";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { guideItems } from "../guide/guide";
import { dayCount, dayPhotos } from "./count";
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
    error: "Your pages changed while they were read. Tap Read my sheet again.",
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
// none; without it, change sees no photos and nothing is written. The count's
// lines are read from its pages, so on a draft a page retaken or removed
// clears them until the sheet is read again; an added page only leaves them
// short.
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
    const before = count?.photos ?? [];
    const photos = change(before);
    if (!Array.isArray(photos)) return photos;
    if (count && photos !== before) {
      await tx
        .update(inventoryCount)
        .set({ photos, updatedAt: new Date() })
        .where(eq(inventoryCount.id, count.id));
      if (
        count.status === "draft" &&
        before.some((url) => !photos.includes(url))
      ) {
        await tx
          .delete(countLine)
          .where(eq(countLine.inventoryCountId, count.id));
      }
    }
    return null;
  });
}

// Deletes blobs no count holds any more. A failure only leaves them in the
// store, so it is logged rather than shown.
async function drop(urls: string[]) {
  try {
    await del(urls);
  } catch (error) {
    console.error("Deleting count photos failed:", error);
  }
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
    const photos = await dayPhotos(place.id, date);
    const held = heldAt(photos, path);
    // Refused before the upload; changePhotos checks again under its lock.
    if (!held && photos.length >= MAX_PAGES) return PROBLEM.full;
    const url = held ?? (await store(path, file));
    const refused = await changePhotos(place.id, date, true, (photos) => {
      if (photos.includes(url)) return photos;
      if (photos.length >= MAX_PAGES) return PROBLEM.full;
      return [...photos, url];
    });
    if (refused) {
      after(() => drop([url]));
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
    const photos = await dayPhotos(place.id, date);
    const held = heldAt(photos, path);
    // Refused before the upload; changePhotos checks again under its lock.
    if (!held && !photos.includes(old)) return goneNow();
    const url = held ?? (await store(path, file));
    let replaced = false;
    const refused = await changePhotos(place.id, date, false, (photos) => {
      if (photos.includes(url)) return photos;
      const at = photos.indexOf(old);
      if (at === -1) return PROBLEM.gone;
      replaced = true;
      return photos.with(at, url);
    });
    if (refused) {
      after(() => drop([url]));
      return goneNow();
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
    await changePhotos(place.id, date, false, (photos) => {
      if (!photos.includes(url)) return photos;
      removed = true;
      return photos.filter((photo) => photo !== url);
    });
    if (removed) after(() => drop([url]));
  } catch (error) {
    console.error("Removing a count page failed:", error);
    return { error: "Couldn't remove the page. Try again." };
  }

  revalidatePath("/order", "layout");
  return null;
}

// Reads tonight's count sheet, every page at once, into the count's lines:
// one per counted item in the sheet's order, an item on several pages summed
// (mergePages), each matched to the order guide by name (matchCountRows).
// unreadable holds the page numbers that couldn't be read, whose items are
// left out; lines is how many lines were saved. A page whose photo is missing
// from the store, or a PDF the API refuses, is named for the chef to retake or
// remove. Any other Blob, network or API failure fails the whole read with Try
// again rather than blaming a page; claude.ts's client retries what can pass.
export async function readSheet(
  input: z.input<typeof read>,
): Promise<{ unreadable: number[]; lines: number } | Problem> {
  const parsed = read.safeParse(input);
  if (!parsed.success) return { error: "Couldn't read the sheet. Try again." };
  const { date } = parsed.data;
  const problem = dayProblem(date);
  if (problem) return problem;

  try {
    const place = await demoRestaurant();
    if (!place) return NO_RESTAURANT;
    const [count] = await dayCount(db, place.id, date);
    if (!count || count.photos.length === 0) return PROBLEM.noPages;
    if (count.status === "submitted") return PROBLEM.submitted;

    // Every page is loaded before any is read, so a missing one is named
    // without paying for the others' reads.
    const files = await Promise.all(count.photos.map(loadPage));
    const missing = files.indexOf(null);
    if (missing !== -1) {
      return {
        error: `Page ${missing + 1} is missing. Retake or remove it, then read again.`,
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
    const unreadable = pages.flatMap((rows, i) =>
      rows === null ? [i + 1] : [],
    );
    const merged = mergePages(pages.filter((rows) => rows !== null));

    const saved = await db.transaction(
      async (tx): Promise<number | Problem> => {
        // Locked so a submit or a page change can't land between the checks
        // and the write.
        const [now] = await dayCount(tx, place.id, date).for("update");
        if (now?.status !== "draft") return PROBLEM.submitted;
        // A page retaken or removed while the sheet was read; these lines
        // would be from the old photos.
        if (
          now.photos.length !== count.photos.length ||
          now.photos.some((url, i) => url !== count.photos[i])
        ) {
          revalidatePath("/order", "layout");
          return PROBLEM.changed;
        }
        const lines = matchCountRows(merged, await guideItems(tx, place.id));
        // A read replaces all of the count's lines, any the chef added
        // included: keeping those would collide with a read line of the same
        // name on count_line's unique name. A page unreadable this time also
        // loses the lines an earlier read took from it; Couldn't read names
        // it at once.
        await tx
          .delete(countLine)
          .where(eq(countLine.inventoryCountId, now.id));
        if (lines.length > 0) {
          await tx.insert(countLine).values(
            lines.map((line) => ({
              inventoryCountId: now.id,
              guideItemId: line.guideItemId,
              name: line.name,
              // count_line.unit can't be blank. A matched line has the guide's
              // unit; a new name with none written gets one until review fixes
              // the name.
              unit: line.unit ?? "each",
              quantity: line.quantity,
              section: line.section,
              position: line.position,
            })),
          );
        }
        return lines.length;
      },
    );
    if (typeof saved !== "number") return saved;
    revalidatePath("/order", "layout");
    return { unreadable, lines: saved };
  } catch (error) {
    console.error("Reading the count sheet failed:", error);
    return { error: "Couldn't read the sheet. Try again." };
  }
}
