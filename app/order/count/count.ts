import "server-only";
import { del } from "@vercel/blob";
import { and, asc, eq } from "drizzle-orm";
import { type Transaction, db } from "@/db";
import { countLine, inventoryCount } from "@/db/schema";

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
    })
    .from(inventoryCount)
    .where(
      and(
        eq(inventoryCount.restaurantId, restaurantId),
        eq(inventoryCount.businessDate, date),
      ),
    );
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
