"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { del, put } from "@vercel/blob";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { inventoryCount } from "@/db/schema";
import { businessDate, isLocked } from "@/lib/business-date";
import { MAX_PAGES, MAX_PAGE_BYTES, MAX_PAGE_MB } from "@/lib/order";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { dayCount, dayPhotos } from "./count";

const TYPES = { "image/jpeg": "jpg", "application/pdf": "pdf" } as const;

// The phone redraws every photo as a JPEG before sending it, so a page is a
// JPEG or a PDF.
const page = z.object({
  date: z.iso.date(),
  // Made by the phone for each page it sends, so sending the same page again
  // writes the same blob rather than a second page.
  id: z.uuid(),
  file: z
    .file()
    .max(MAX_PAGE_BYTES)
    .mime(Object.keys(TYPES) as (keyof typeof TYPES)[]),
});
const retake = page.extend({ old: z.url() });
const remove = z.object({ date: z.iso.date(), url: z.url() });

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
  return `counts/${date}/${id}.${TYPES[file.type as keyof typeof TYPES]}`;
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
// none; without it, change sees no photos and nothing is written.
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
