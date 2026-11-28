import "server-only";
import { and, eq } from "drizzle-orm";
import { type Transaction, db } from "@/db";
import { inventoryCount } from "@/db/schema";

// The restaurant's count for the business date, as a list of at most one.
export function dayCount(
  client: typeof db | Transaction,
  restaurantId: number,
  date: string,
) {
  return client
    .select({ id: inventoryCount.id, photos: inventoryCount.photos })
    .from(inventoryCount)
    .where(
      and(
        eq(inventoryCount.restaurantId, restaurantId),
        eq(inventoryCount.businessDate, date),
      ),
    );
}

// The photos of the restaurant's count for the business date, in page order;
// none before the day's first page.
export async function dayPhotos(restaurantId: number, date: string) {
  const [count] = await dayCount(db, restaurantId, date);
  return count?.photos ?? [];
}
