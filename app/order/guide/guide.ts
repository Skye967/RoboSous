import "server-only";
import { eq, sql } from "drizzle-orm";
import { type Transaction, db } from "@/db";
import { guideItem, vendor } from "@/db/schema";

// The restaurant's order guide, sorted by vendor, then name, ignoring case,
// as Guide lists it.
export function guideItems(
  client: typeof db | Transaction,
  restaurantId: number,
) {
  return client
    .select({
      id: guideItem.id,
      name: guideItem.name,
      unit: guideItem.unit,
      par: guideItem.par,
      vendorId: guideItem.vendorId,
      vendorName: vendor.name,
    })
    .from(guideItem)
    .innerJoin(vendor, eq(vendor.id, guideItem.vendorId))
    .where(eq(guideItem.restaurantId, restaurantId))
    .orderBy(sql`lower(${vendor.name})`, sql`lower(${guideItem.name})`);
}
