import "server-only";
import { revalidatePath } from "next/cache";
import { del } from "@vercel/blob";
import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import { type Transaction, db } from "@/db";
import {
  countLine,
  countStatusEnum,
  guideItem,
  inventoryCount,
  orderLine,
  vendor,
} from "@/db/schema";
import { businessDate, isLocked } from "@/lib/business-date";
import { uniqueViolation } from "@/lib/db-errors";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";

// Server code the order tool's pages and Server Actions share, and drop,
// which Settings' reset uses too. Kept out of the "use server" files, where
// an export would be a public action.

// final: sending the same change again can't save it.
export type Problem = { error: string; final?: true };
export type Result = Problem | null;
// field: the form field a refusal is about.
export type Field = { error: string; field?: "name" } | null;

// The screen is refreshed with a refusal, as it is behind the database.
export function refresh<T extends { error: string }>(problem: T) {
  revalidatePath("/order", "layout");
  return problem;
}

// A line or item the screen refers to has gone.
export const lineGone = () =>
  refresh({ error: "That line was already changed. Check the list again." });
export const itemGone = () =>
  refresh({ error: "That item is no longer in your order guide." });

// The restaurant's guide item named name, ignoring case, or undefined.
export async function itemNamed(
  tx: Transaction,
  restaurantId: number,
  name: string,
) {
  const [item] = await tx
    .select({ id: guideItem.id })
    .from(guideItem)
    .where(
      and(
        eq(guideItem.restaurantId, restaurantId),
        eq(sql`lower(${guideItem.name})`, sql`lower(${name})`),
      ),
    );
  return item;
}

// A guide item of the restaurant with its vendor's name, or undefined when it
// was deleted.
export async function itemOf(
  tx: Transaction,
  restaurantId: number,
  itemId: number,
) {
  const [item] = await tx
    .select({
      id: guideItem.id,
      name: guideItem.name,
      unit: guideItem.unit,
      par: guideItem.par,
      vendorName: vendor.name,
    })
    .from(guideItem)
    .innerJoin(vendor, eq(vendor.id, guideItem.vendorId))
    .where(
      and(eq(guideItem.id, itemId), eq(guideItem.restaurantId, restaurantId)),
    );
  return item;
}

export const NO_RESTAURANT = {
  error: "No restaurant yet.",
  final: true,
} as const;
const LOCKED = { error: "This day is locked.", final: true } as const;
const OUTDATED = {
  error: "This page is out of date. Go back to Today.",
  final: true,
} as const;

// A write goes only to today's count; a day whose business date has passed is
// locked, and a screen left open across 4am still sends its own date. A
// refusal refreshes the screen, so it shows the day it is now.
export function dayProblem(date: string): Result {
  const now = new Date();
  if (isLocked(date, now, TIME_ZONE)) return refresh(LOCKED);
  if (date !== businessDate(now, TIME_ZONE)) return refresh(OUTDATED);
  return null;
}

type CountStatus = (typeof countStatusEnum.enumValues)[number];

// Runs write on today's count, locked for update. missing is the refusal when
// there is no count, and refuse gives one for a status the write isn't for,
// else null. A refusal
// must be returned before the first write, since returning from the
// transaction commits it. unique maps a unique index a write broke to its
// refusal, and the screen is refreshed, as it may be behind the database; any
// other failure gives failed.
export async function onCount(
  date: string,
  failed: string,
  missing: () => Problem,
  refuse: (status: CountStatus) => Problem | null,
  write: (
    tx: Transaction,
    count: {
      id: number;
      restaurantId: number;
      status: CountStatus;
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
      if (!count) return missing();
      const refused = refuse(count.status);
      if (refused) return refused;
      return write(tx, { ...count, restaurantId: place.id });
    });
    if (result) return result;
  } catch (error) {
    const index = uniqueViolation(error);
    const refused = typeof index === "string" ? unique?.(index) : undefined;
    if (refused) return refresh(refused);
    console.error(`${failed}:`, error);
    return { error: `${failed}. Try again.` };
  }
  revalidatePath("/order", "layout");
  return null;
}

// The restaurant's count for the business date, as a list of at most one.
export function dayCount(
  client: typeof db | Transaction,
  restaurantId: number,
  date: string,
) {
  return client
    .select({
      id: inventoryCount.id,
      status: inventoryCount.status,
      photos: inventoryCount.photos,
      readPhotos: inventoryCount.readPhotos,
      // Once submitted, the submit time: the count's other writes refuse a
      // submitted count, and edits after it write only its lines.
      updatedAt: inventoryCount.updatedAt,
    })
    .from(inventoryCount)
    .where(
      and(
        eq(inventoryCount.restaurantId, restaurantId),
        eq(inventoryCount.businessDate, date),
      ),
    );
}

// The restaurant's submitted counts for business dates before date: its
// saved days.
export function submittedBefore(restaurantId: number, date: string) {
  return and(
    eq(inventoryCount.restaurantId, restaurantId),
    eq(inventoryCount.status, "submitted"),
    lt(inventoryCount.businessDate, date),
  );
}

// The business date of the restaurant's last submitted count before date,
// or undefined when there is none.
export async function lastSavedDate(restaurantId: number, date: string) {
  const [count] = await db
    .select({ date: inventoryCount.businessDate })
    .from(inventoryCount)
    .where(submittedBefore(restaurantId, date))
    .orderBy(desc(inventoryCount.businessDate))
    .limit(1);
  return count?.date;
}

// The business date of the restaurant's first submitted count after date and
// before today, or undefined when there is none.
export async function nextSavedDate(
  restaurantId: number,
  date: string,
  today: string,
) {
  const [count] = await db
    .select({ date: inventoryCount.businessDate })
    .from(inventoryCount)
    .where(
      and(
        submittedBefore(restaurantId, today),
        gt(inventoryCount.businessDate, date),
      ),
    )
    .orderBy(asc(inventoryCount.businessDate))
    .limit(1);
  return count?.date;
}

// The lines of the restaurant's count for the business date, in position
// order (countLine in db/schema.ts); none before the sheet is read or an item
// added.
export async function dayLines(restaurantId: number, date: string) {
  return db
    .select({
      id: countLine.id,
      guideItemId: countLine.guideItemId,
      name: countLine.name,
      unit: countLine.unit,
      quantity: countLine.quantity,
      section: countLine.section,
      addedByChef: countLine.addedByChef,
      changedByChef: countLine.changedByChef,
    })
    .from(countLine)
    .innerJoin(
      inventoryCount,
      eq(countLine.inventoryCountId, inventoryCount.id),
    )
    .where(
      and(
        eq(inventoryCount.restaurantId, restaurantId),
        eq(inventoryCount.businessDate, date),
      ),
    )
    .orderBy(asc(countLine.position));
}

// The vendor an order line is listed under: the chef's vendor for the day
// when set, else the guide's. Its JS twin is vendorBands' band key in
// lib/order.ts; change them together.
export const listVendor = sql`coalesce(${orderLine.vendorNameChef}, ${orderLine.vendorName})`;

// The order lines of the restaurant's count for the business date, grouped
// by vendor as the order list shows them: the chef's vendor for the day when
// set, else the guide's, ignoring case (orderLine in db/schema.ts), then by
// name. None before the count is submitted.
export async function orderLines(restaurantId: number, date: string) {
  return db
    .select({
      id: orderLine.id,
      guideItemId: orderLine.guideItemId,
      name: orderLine.name,
      unit: orderLine.unit,
      vendorName: orderLine.vendorName,
      vendorNameChef: orderLine.vendorNameChef,
      par: orderLine.par,
      amountApp: orderLine.amountApp,
      amountChef: orderLine.amountChef,
      countAtEdit: orderLine.countAtEdit,
      addedByChef: orderLine.addedByChef,
    })
    .from(orderLine)
    .innerJoin(
      inventoryCount,
      eq(orderLine.inventoryCountId, inventoryCount.id),
    )
    .where(
      and(
        eq(inventoryCount.restaurantId, restaurantId),
        eq(inventoryCount.businessDate, date),
      ),
    )
    .orderBy(sql`lower(${listVendor})`, sql`lower(${orderLine.name})`);
}

// Whether the restaurant's count for the business date has any lines.
export async function dayHasLines(restaurantId: number, date: string) {
  const [line] = await db
    .select({ id: countLine.id })
    .from(countLine)
    .innerJoin(
      inventoryCount,
      eq(countLine.inventoryCountId, inventoryCount.id),
    )
    .where(
      and(
        eq(inventoryCount.restaurantId, restaurantId),
        eq(inventoryCount.businessDate, date),
      ),
    )
    .limit(1);
  return line !== undefined;
}

// Deletes blobs no count holds any more. A failure only leaves them in the
// store, so it is logged rather than shown. Kept out of the "use server"
// files, where an export would be a public action.
export async function drop(urls: string[]) {
  try {
    await del(urls);
  } catch (error) {
    console.error("Deleting count photos failed:", error);
  }
}
