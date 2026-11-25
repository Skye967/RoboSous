"use server";

import { revalidatePath } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import { and, eq, isNull, notExists, or, sql } from "drizzle-orm";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { z } from "zod";
import { db } from "@/db";
import {
  countLine,
  guideItem,
  inventoryCount,
  orderLine,
  vendor,
} from "@/db/schema";
import { businessDate } from "@/lib/business-date";
import { orderAmount } from "@/lib/order";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";

// guide_item_par holds par under 1000000; the database doesn't limit the
// text, so the cap is held here. item-form.tsx's MAX_TEXT and PAR_LIMIT
// mirror these bounds. Ids are int4 in the database.
const inputSchema = z.object({
  id: z.int().positive().max(2147483647).optional(),
  name: z.string().trim().min(1).max(80),
  vendor: z.string().trim().min(1).max(80),
  unit: z.string().trim().min(1).max(80),
  par: z.number().min(0).lt(1000000).nullable(),
});

type SaveGuideItemInput = z.input<typeof inputSchema>;
type Result = { error: string; field?: "name" } | null;

// The unique index a failed write broke, or null when it failed otherwise.
// Drizzle wraps pg's error, which carries the code and the index's name.
function uniqueViolation(error: unknown) {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (
    cause instanceof Error &&
    "code" in cause &&
    cause.code === "23505" &&
    "constraint" in cause
  ) {
    return cause.constraint;
  }
  return null;
}

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Removes the vendor once no guide item has it. There is no vendor screen, so
// a vendor is kept only while it has items, and one left empty would
// otherwise stay a choice in Edit item for good.
async function dropEmptyVendor(tx: Transaction, vendorId: number) {
  await tx
    .delete(vendor)
    .where(
      and(
        eq(vendor.id, vendorId),
        notExists(
          tx
            .select({ id: guideItem.id })
            .from(guideItem)
            .where(eq(guideItem.vendorId, vendorId)),
        ),
      ),
    );
}

// Today's lines not linked to any item, named name ignoring case.
function unlinkedNamed(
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
// this save keeps from happening; if both did, renaming them to one name
// would break count_line_name and the save be refused.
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

const REFUSED = {
  gone: { error: "This item was deleted. Go back to the guide." },
  item: (name: string) => ({
    error: `There's already an item called ${name}.`,
    field: "name" as const,
  }),
  count: (name: string) => ({
    error: `Today's count already has a line called ${name}.`,
    field: "name" as const,
  }),
  order: (name: string) => ({
    error: `Today's order list already has a line called ${name}.`,
    field: "name" as const,
  }),
};

// Adds an item to the order guide, or saves the chef's edit of one. The vendor
// is found by name ignoring case, or added; one the item leaves with no items
// is removed. Today's count and order lines for the item (linesOf) follow it,
// taking its id, name, unit and, on the order line, vendor and par, since a
// day not yet locked follows its guide items (the order tables' comment in
// db/schema.ts); earlier days are locked and keep their copies. A rename onto
// the name of one of today's lines that no item has is refused rather than
// merged; one onto another item's name is refused by guide_item_name. A unit
// change relabels today's count in the new unit with no conversion, since the
// guide has no pack sizes, and recalculates the amount from it; the chef
// re-enters the count or sets the amount on the order list. Null when saved.
export async function saveGuideItem(
  input: SaveGuideItemInput,
): Promise<Result> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the item and try again." };
  const { id, name, vendor: vendorName, unit, par } = parsed.data;

  try {
    const place = await demoRestaurant();
    if (!place) return { error: "No restaurant yet." };

    // Each refusal is returned before the first write, since returning from
    // the transaction commits it.
    const refused = await db.transaction(async (tx): Promise<Result> => {
      const [today] = await tx
        .select({ id: inventoryCount.id })
        .from(inventoryCount)
        .where(
          and(
            eq(inventoryCount.restaurantId, place.id),
            eq(
              inventoryCount.businessDate,
              businessDate(new Date(), TIME_ZONE),
            ),
          ),
        );

      let before: { id: number; vendorId: number; name: string } | undefined;
      if (id !== undefined) {
        [before] = await tx
          .select({
            id: guideItem.id,
            vendorId: guideItem.vendorId,
            name: guideItem.name,
          })
          .from(guideItem)
          .where(
            and(eq(guideItem.id, id), eq(guideItem.restaurantId, place.id)),
          );
        if (!before) return REFUSED.gone;

        if (today && before.name.toLowerCase() !== name.toLowerCase()) {
          const [counted] = await tx
            .select({ id: countLine.id })
            .from(countLine)
            .where(unlinkedNamed(countLine, today.id, name));
          if (counted) return REFUSED.count(name);
          const [ordered] = await tx
            .select({ id: orderLine.id })
            .from(orderLine)
            .where(unlinkedNamed(orderLine, today.id, name));
          if (ordered) return REFUSED.order(name);
        }
      }

      const [found] = await tx
        .select({ id: vendor.id, name: vendor.name })
        .from(vendor)
        .where(
          and(
            eq(vendor.restaurantId, place.id),
            eq(sql`lower(${vendor.name})`, sql`lower(${vendorName})`),
          ),
        );
      const [seller] = found
        ? [found]
        : await tx
            .insert(vendor)
            .values({ restaurantId: place.id, name: vendorName })
            .returning({ id: vendor.id, name: vendor.name });

      const fields = { vendorId: seller.id, name, unit, par };
      let itemId: number;
      if (before) {
        itemId = before.id;
        await tx
          .update(guideItem)
          .set({ ...fields, updatedAt: new Date() })
          .where(eq(guideItem.id, itemId));
        if (before.vendorId !== seller.id) {
          await dropEmptyVendor(tx, before.vendorId);
        }
      } else {
        [{ id: itemId }] = await tx
          .insert(guideItem)
          .values({ restaurantId: place.id, ...fields })
          .returning({ id: guideItem.id });
      }
      if (!today) return null;

      // Added, the item takes over today's unlinked lines with its name.
      // UPDATE reads each row as it was, so guide_item_id is still null on a
      // line being linked.
      const chefVendor = sql`case when ${orderLine.guideItemId} is null and ${orderLine.addedByChef} then coalesce(${orderLine.vendorNameChef}, ${orderLine.vendorName}) else ${orderLine.vendorNameChef} end`;
      const oldName = before?.name ?? name;
      const [counted] = await tx
        .update(countLine)
        .set({ guideItemId: itemId, name, unit, updatedAt: new Date() })
        .where(linesOf(countLine, today.id, itemId, oldName))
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
        .where(linesOf(orderLine, today.id, itemId, oldName));
      return null;
    });
    if (refused) return refused;
  } catch (error) {
    // The unique indexes refuse what the checks above don't cover: a
    // duplicate item name, or a line name two saves raced past.
    switch (uniqueViolation(error)) {
      case "guide_item_name":
        return REFUSED.item(name);
      case "count_line_name":
        return REFUSED.count(name);
      case "order_line_name":
        return REFUSED.order(name);
    }
    console.error("Saving the guide item failed:", error);
    return { error: "Couldn't save. Try again." };
  }

  // The whole order tool, as today's count and order list may show the item.
  revalidatePath("/order", "layout");
  return null;
}

const deleteSchema = z.object({ id: z.int().positive().max(2147483647) });

// Deletes a guide item for good, and its vendor if it was the vendor's last.
// Its count lines keep their copied name and unit, and its order lines also
// vendor and par, with guide_item_id set null by the foreign keys. Once
// deleted, or already gone, it redirects to the guide, so the response renders
// the guide rather than the deleted item's page; replace takes that page out
// of history, so Back doesn't reopen it. Returns only an error.
export async function deleteGuideItem(
  input: z.input<typeof deleteSchema>,
): Promise<Result> {
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return { error: "Couldn't delete. Try again." };

  try {
    const place = await demoRestaurant();
    if (!place) return { error: "No restaurant yet." };
    await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(guideItem)
        .where(
          and(
            eq(guideItem.id, parsed.data.id),
            eq(guideItem.restaurantId, place.id),
          ),
        )
        .returning({ vendorId: guideItem.vendorId });
      if (deleted) await dropEmptyVendor(tx, deleted.vendorId);
    });
  } catch (error) {
    console.error("Deleting the guide item failed:", error);
    return { error: "Couldn't delete. Try again." };
  }

  revalidatePath("/order", "layout");
  // Outside the try: redirect throws to make Next navigate.
  redirect("/order/guide", RedirectType.replace);
}
