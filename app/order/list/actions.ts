"use server";

import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { countLine, orderLine } from "@/db/schema";
import { PAR_LIMIT } from "@/lib/order";
import {
  itemGone,
  itemNamed,
  itemOf,
  lineGone,
  onCount,
  refresh,
} from "../count/count";
import { id, text } from "../guide/write";

// Changes to tonight's order list. Each is for that day only: the order guide
// doesn't change.

// amount_chef is a whole number of the item's unit, held under PAR_LIMIT as
// the steppers are.
const amount = z.int().min(0).lt(PAR_LIMIT);
const amountInput = z.object({
  date: z.iso.date(),
  lineId: id,
  amount: amount.nullable(),
});
const vendorInput = z.object({ date: z.iso.date(), lineId: id, vendor: text });
const itemInput = z.object({ date: z.iso.date(), itemId: id, amount });
const oneOffInput = z.object({
  date: z.iso.date(),
  name: text,
  unit: text,
  vendor: text,
  amount,
});

// There is no order list until tonight's count is submitted, such as after a
// reset; the refresh shows the empty state.
const noList = () =>
  refresh({
    error: "There's no order list yet. Take inventory first.",
    final: true,
  } as const);

// Runs write on tonight's count once it is submitted, the order list's day
// (onCount).
function onList(
  date: string,
  failed: string,
  write: Parameters<typeof onCount>[4],
  unique?: Parameters<typeof onCount>[5],
) {
  return onCount(
    date,
    failed,
    noList,
    (status) => (status === "submitted" ? null : noList()),
    write,
    unique,
  );
}

// Sets the chef's amount of a line, or with null, Reset to app, clears it.
// count_at_edit is the item's count as the amount is set, null when it
// wasn't counted, so a later change to the count shows Count changed
// (recalcOrderList). Reset leaves the chef's vendor (orderLine in
// db/schema.ts). Null when saved.
export async function saveAmount(input: z.input<typeof amountInput>) {
  const parsed = amountInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't save. Try again." };
  const { date, lineId, amount } = parsed.data;
  return onList(date, "Couldn't save", async (tx, { id: countId }) => {
    const [saved] = await tx
      .update(orderLine)
      .set({
        amountChef: amount,
        countAtEdit:
          amount === null
            ? null
            : sql`(select ${countLine.quantity} from ${countLine} where ${countLine.inventoryCountId} = ${orderLine.inventoryCountId} and lower(${countLine.name}) = lower(${orderLine.name}))`,
        updatedAt: new Date(),
      })
      .where(
        and(eq(orderLine.id, lineId), eq(orderLine.inventoryCountId, countId)),
      )
      .returning({ id: orderLine.id });
    return saved ? null : lineGone();
  });
}

// Moves a line to another vendor for the day. Moving it back to its own
// vendor (vendor_name) saves null, as orderLine in db/schema.ts requires.
// Null when saved.
export async function changeVendor(input: z.input<typeof vendorInput>) {
  const parsed = vendorInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't move it. Try again." };
  const { date, lineId, vendor: name } = parsed.data;
  return onList(date, "Couldn't move it", async (tx, { id: countId }) => {
    const [saved] = await tx
      .update(orderLine)
      .set({
        vendorNameChef: sql`case when lower(${name}) = lower(${orderLine.vendorName}) then null else ${name} end`,
        updatedAt: new Date(),
      })
      .where(
        and(eq(orderLine.id, lineId), eq(orderLine.inventoryCountId, countId)),
      )
      .returning({ id: orderLine.id });
    return saved ? null : lineGone();
  });
}

// Add item: a guide item that wasn't counted, with the chef's amount. The app
// has no amount for it until it's counted. Add item sends here only items not
// on the list; one sent from a stale screen is refused by order_line's unique
// keys. Null when added.
export async function addItem(input: z.input<typeof itemInput>) {
  const parsed = itemInput.safeParse(input);
  if (!parsed.success) return { error: "Couldn't add the item. Try again." };
  const { date, itemId, amount } = parsed.data;
  return onList(
    date,
    "Couldn't add the item",
    async (tx, { id: countId, restaurantId }) => {
      const item = await itemOf(tx, restaurantId, itemId);
      if (!item) return itemGone();
      await tx.insert(orderLine).values({
        inventoryCountId: countId,
        guideItemId: item.id,
        name: item.name,
        unit: item.unit,
        vendorName: item.vendorName,
        par: item.par,
        amountChef: amount,
        addedByChef: true,
      });
      return null;
    },
    () => ({ error: "That item is already on your order list." }),
  );
}

// Add item: a one-off not in the order guide, under the vendor the chef adds
// it from, for that day only. No vendor or guide item is made. A name in the
// guide is refused, as that item is picked from the list instead. Null when
// added.
export async function addOneOff(input: z.input<typeof oneOffInput>) {
  const parsed = oneOffInput.safeParse(input);
  if (!parsed.success) return { error: "Check the item and try again." };
  const { date, name, unit, vendor: vendorName, amount } = parsed.data;
  return onList(
    date,
    "Couldn't add the item",
    async (tx, { id: countId, restaurantId }) => {
      if (await itemNamed(tx, restaurantId, name)) {
        return {
          error: `There's already an item called ${name}. Pick it from the list.`,
          field: "name",
        };
      }
      await tx.insert(orderLine).values({
        inventoryCountId: countId,
        name,
        unit,
        vendorName,
        amountChef: amount,
        addedByChef: true,
      });
      return null;
    },
    (index) =>
      index === "order_line_name"
        ? { error: `Your order list already has ${name}.`, field: "name" }
        : undefined,
  );
}
