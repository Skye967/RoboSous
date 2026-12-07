import "server-only";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import type { Transaction } from "@/db";
import { countLine, guideItem, orderLine, vendor } from "@/db/schema";
import { type GuideItem, MAX_TEXT, PAR_LIMIT, orderAmount } from "@/lib/order";

// Writing guide items, for the guide's actions and Review inventory's Add to
// order guide. Kept out of the "use server" files, where an export would be
// a public action.

// Ids are int4 in the database.
export const id = z.int().positive().max(2147483647);
export const text = z.string().trim().min(1).max(MAX_TEXT);
export const inputSchema = z.object({
  id: id.optional(),
  name: text,
  vendor: text,
  unit: text,
  par: z.number().min(0).lt(PAR_LIMIT).nullable(),
});

// Today's lines not linked to any item, named name ignoring case.
export function unlinkedNamed(
  table: typeof countLine | typeof orderLine,
  countId: number,
  name: string,
) {
  return and(
    eq(table.inventoryCountId, countId),
    isNull(table.guideItemId),
    eq(sql`lower(${table.name})`, sql`lower(${name})`),
  );
}

// Today's lines that belong to the item: linked to it, or not linked to any
// item and named as it was, since lines match their item by guide_item_id or
// by lower(name) (countLine in db/schema.ts). At most one row is linked
// (unique on guide_item_id and the count). An unlinked row with another name
// can match too only if the linked line's name differs from its item's, which
// writeGuideItem keeps from happening by renaming linked lines with their
// item; if both did, renaming them to one name would break count_line_name
// and the write be refused.
function linesOf(
  table: typeof countLine | typeof orderLine,
  countId: number,
  itemId: number,
  name: string,
) {
  return or(
    and(eq(table.inventoryCountId, countId), eq(table.guideItemId, itemId)),
    unlinkedNamed(table, countId, name),
  );
}

export type Seller = { id: number; name: string };

export function addVendor(tx: Transaction, restaurantId: number, name: string) {
  return tx
    .insert(vendor)
    .values({ restaurantId, name })
    .returning({ id: vendor.id, name: vendor.name })
    .then(([added]) => added);
}

// Adds a guide item, or writes over the one it was (before), and makes
// today's count and order lines for it (linesOf) follow, since a day not yet
// locked follows its guide items (the order tables' comment in db/schema.ts);
// earlier days are locked and keep their copies. A unit change relabels
// today's count in the new unit with no conversion, since the guide has no
// pack sizes, and recalculates the amount from it. todayId is today's count,
// undefined when there is none yet. The caller removes a vendor the item
// leaves with no items (dropEmptyVendor).
export async function writeGuideItem(
  tx: Transaction,
  restaurantId: number,
  todayId: number | undefined,
  before: { id: number; name: string } | undefined,
  seller: Seller,
  { name, unit, par }: Pick<GuideItem, "name" | "unit" | "par">,
) {
  const fields = { vendorId: seller.id, name, unit, par };
  let itemId: number;
  if (before) {
    itemId = before.id;
    await tx
      .update(guideItem)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(guideItem.id, itemId));
  } else {
    [{ id: itemId }] = await tx
      .insert(guideItem)
      .values({ restaurantId, ...fields })
      .returning({ id: guideItem.id });
  }
  if (todayId === undefined) return;

  // Added, the item takes over today's unlinked lines with its name.
  // UPDATE reads each row as it was, so guide_item_id is still null on a
  // line being linked.
  const chefVendor = sql`case when ${orderLine.guideItemId} is null and ${orderLine.addedByChef} then coalesce(${orderLine.vendorNameChef}, ${orderLine.vendorName}) else ${orderLine.vendorNameChef} end`;
  const oldName = before?.name ?? name;
  const [counted] = await tx
    .update(countLine)
    .set({ guideItemId: itemId, name, unit, updatedAt: new Date() })
    .where(linesOf(countLine, todayId, itemId, oldName))
    .returning({ quantity: countLine.quantity });
  await tx
    .update(orderLine)
    .set({
      guideItemId: itemId,
      name,
      unit,
      vendorName: seller.name,
      // A one-off the chef added, now linked, keeps its vendor as the
      // chef's; other unlinked lines take the guide's. A chef's vendor
      // that is now the guide's is saved as null.
      vendorNameChef: sql`case when lower(${chefVendor}) = lower(${seller.name}) then null else ${chefVendor} end`,
      par,
      // Null for a line the chef added for an item that wasn't counted.
      amountApp: counted ? orderAmount(par, counted.quantity) : null,
      updatedAt: new Date(),
    })
    .where(linesOf(orderLine, todayId, itemId, oldName));
}

// The restaurant's vendor named name, ignoring case, or a new one by that
// name.
export async function vendorNamed(
  tx: Transaction,
  restaurantId: number,
  name: string,
): Promise<Seller> {
  const [found] = await tx
    .select({ id: vendor.id, name: vendor.name })
    .from(vendor)
    .where(
      and(
        eq(vendor.restaurantId, restaurantId),
        eq(sql`lower(${vendor.name})`, sql`lower(${name})`),
      ),
    );
  return found ?? addVendor(tx, restaurantId, name);
}
