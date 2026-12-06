"use server";

import { revalidatePath } from "next/cache";
import { RedirectType, redirect } from "next/navigation";
import { and, eq, isNull, notExists, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, type Transaction } from "@/db";
import {
  countLine,
  guideItem,
  inventoryCount,
  orderLine,
  vendor,
} from "@/db/schema";
import { businessDate } from "@/lib/business-date";
import { uniqueViolation } from "@/lib/db-errors";
import { type GuidePageRow, MAX_ROWS } from "@/lib/guide-import";
import {
  type GuideItem,
  MAX_PAGE_BYTES,
  MAX_PAGE_MB,
  MAX_TEXT,
  PAGE_TYPES,
  PAR_LIMIT,
  type PageType,
  orderAmount,
} from "@/lib/order";
import { key, mergeOrderGuide } from "@/lib/order-merge";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { guideItems } from "./guide";
import { readGuidePage } from "./read";

const text = z.string().trim().min(1).max(MAX_TEXT);
// Ids are int4 in the database.
const inputSchema = z.object({
  id: z.int().positive().max(2147483647).optional(),
  name: text,
  vendor: text,
  unit: text,
  par: z.number().min(0).lt(PAR_LIMIT).nullable(),
});

type SaveGuideItemInput = z.input<typeof inputSchema>;
type Result = { error: string; field?: "name" } | null;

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

// Today's count, by business date, or undefined before one is started.
async function todaysCount(tx: Transaction, restaurantId: number) {
  const [today] = await tx
    .select({ id: inventoryCount.id })
    .from(inventoryCount)
    .where(
      and(
        eq(inventoryCount.restaurantId, restaurantId),
        eq(inventoryCount.businessDate, businessDate(new Date(), TIME_ZONE)),
      ),
    );
  return today;
}

type Seller = { id: number; name: string };

function addVendor(tx: Transaction, restaurantId: number, name: string) {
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
async function writeGuideItem(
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

// Adds an item to the order guide, or saves the chef's edit of one, through
// writeGuideItem. The vendor is found by name ignoring case, or added; one
// the item leaves with no items is removed. A rename onto the name of one of
// today's lines that no item has is refused rather than merged; one onto
// another item's name is refused by guide_item_name. After a unit change the
// chef re-enters the count or sets the amount on the order list. Null when
// saved.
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
      const today = await todaysCount(tx, place.id);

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
      const seller = found ?? (await addVendor(tx, place.id, vendorName));
      await writeGuideItem(tx, place.id, today?.id, before, seller, {
        name,
        unit,
        par,
      });
      if (before && before.vendorId !== seller.id) {
        await dropEmptyVendor(tx, before.vendorId);
      }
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

const guideFile = z.object({
  file: z
    .file()
    .max(MAX_PAGE_BYTES)
    .mime(Object.keys(PAGE_TYPES) as PageType[]),
});

// How long readGuide gives the read, in ms: short of the maxDuration of
// app/order/layout.tsx, so a read that runs past it is stopped and the chef
// told so, rather than the action being cut off with Try again.
const GUIDE_TIME = 270_000;

// Reads an order guide's PDF or photo into its rows, or says why it can't.
// The file is read and dropped, not stored. The phone turns the rows into
// guide items for the review (guidePageItems), and importGuide checks them
// again when they're saved.
export async function readGuide(
  form: FormData,
): Promise<{ rows: GuidePageRow[] } | { error: string }> {
  const signal = AbortSignal.timeout(GUIDE_TIME);
  const parsed = guideFile.safeParse(Object.fromEntries(form));
  if (!parsed.success) {
    return {
      error: `Only a photo or a PDF under ${MAX_PAGE_MB} MB can be read.`,
    };
  }
  const { file } = parsed.data;
  const type = PAGE_TYPES[file.type as PageType].block;
  try {
    if (!(await demoRestaurant())) return { error: "No restaurant yet." };
    const rows = await readGuidePage(
      {
        type,
        data: Buffer.from(await file.arrayBuffer()).toString("base64"),
      },
      signal,
    );
    if (rows) return { rows };
    return {
      error:
        type === "image"
          ? "Couldn't read an order guide from that photo. Try a clearer one, or a CSV of your guide."
          : "Couldn't read an order guide from that PDF. Try a CSV of your guide, or photos of its pages one at a time.",
    };
  } catch (error) {
    console.error("Reading the order guide failed:", error);
    if (signal.aborted) {
      return {
        error:
          type === "image"
            ? "Reading that photo took too long. Try again, or import a CSV of your guide."
            : "Reading that PDF took too long. Try again, or import a CSV of your guide or photos of its pages one at a time.",
      };
    }
    return { error: "Couldn't read the file. Try again." };
  }
}

const importSchema = z
  .array(
    z.object({
      name: text,
      vendorName: text,
      unit: text,
      par: inputSchema.shape.par,
    }),
  )
  .min(1)
  .max(MAX_ROWS);

// Saves an imported order guide as mergeOrderGuide sorts it against the guide
// as saved, through writeGuideItem: a new name is added with the import's
// par, and an item whose unit or vendor differs is updated, keeping its own
// name and par. The merge runs here as well as on the review, so an import
// can't change the par of an item already in the guide. The review sends the
// new items the chef kept and the updated ones. Null when saved.
export async function importGuide(
  input: z.input<typeof importSchema>,
): Promise<{ error: string } | null> {
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) return { error: "Couldn't import. Try again." };

  try {
    const place = await demoRestaurant();
    if (!place) return { error: "No restaurant yet." };
    await db.transaction(async (tx) => {
      const today = await todaysCount(tx, place.id);
      const guide = await guideItems(tx, place.id);
      const { added, updated } = mergeOrderGuide(guide, parsed.data);
      // Every vendor has an item (dropEmptyVendor), so the guide holds them
      // all. A vendor the guide doesn't have is added once, as the merge
      // spells it, and the next item naming it finds it here. Vendors the
      // import empties are removed only at the end, so none is removed while
      // a later item may still name it.
      const vendors = new Map<string, Seller>(
        guide.map((item) => [
          key(item.vendorName),
          { id: item.vendorId, name: item.vendorName },
        ]),
      );
      const sellerOf = async (name: string) => {
        let seller = vendors.get(key(name));
        if (!seller) {
          seller = await addVendor(tx, place.id, name);
          vendors.set(key(name), seller);
        }
        return seller;
      };
      const left = new Set<number>();
      for (const item of added) {
        const seller = await sellerOf(item.vendorName);
        await writeGuideItem(tx, place.id, today?.id, undefined, seller, item);
      }
      // An updated item keeps the guide's id, name and vendorId.
      for (const item of updated) {
        const seller = await sellerOf(item.vendorName);
        await writeGuideItem(tx, place.id, today?.id, item, seller, item);
        if (seller.id !== item.vendorId) left.add(item.vendorId);
      }
      for (const vendorId of left) await dropEmptyVendor(tx, vendorId);
    });
  } catch (error) {
    console.error("Importing the order guide failed:", error);
    return { error: "Couldn't import. Try again." };
  }

  revalidatePath("/order", "layout");
  return null;
}
