import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { ChevronLeftIcon } from "lucide-react";
import { z } from "zod";
import { cn } from "cn";
import {
  NoRestaurant,
  Placeholder,
  overline,
  resetButton,
} from "@/app/(tabs)/shared";
import { db } from "@/db";
import { guideItem, vendor } from "@/db/schema";
import { demoRestaurant } from "@/lib/tonight";
import { ItemForm } from "./item-form";

// Add item and Edit item: the same screen, which loads the item when given
// its id, the [id] segment of the route.
export function ItemScreen({ id }: { id?: Promise<string> }) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <Link
        href="/order/guide"
        className={cn(resetButton, "-mt-2 flex items-center gap-1 self-start")}
      >
        <ChevronLeftIcon
          aria-hidden="true"
          className="size-[18px] stroke-[2.5]"
        />
        Order guide
      </Link>
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>Order guide item</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          {id ? "Edit item" : "Add item"}
        </h1>
      </header>
      <Suspense fallback={<Placeholder cards={["h-24", "h-36", "h-32"]} />}>
        <Loaded id={id} />
      </Suspense>
    </div>
  );
}

// Plain decimal ids only, so "07" or "7.0" doesn't open item 7.
const idSchema = z
  .string()
  .regex(/^[1-9]\d*$/)
  .transform(Number)
  // guide_item.id is int4; a larger id is no item, not a database error.
  .pipe(z.int().max(2147483647));

async function Loaded({ id }: { id?: Promise<string> }) {
  // Keeps the database read out of the build's prerender, so it waits for a
  // request.
  await io();
  let itemId: number | undefined;
  if (id) {
    const parsed = idSchema.safeParse(await id);
    if (!parsed.success) notFound();
    itemId = parsed.data;
  }
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="build its order guide" />;

  const [[item], vendors] = await Promise.all([
    itemId === undefined
      ? []
      : db
          .select({
            id: guideItem.id,
            name: guideItem.name,
            vendorName: vendor.name,
            unit: guideItem.unit,
            par: guideItem.par,
          })
          .from(guideItem)
          .innerJoin(vendor, eq(vendor.id, guideItem.vendorId))
          .where(
            and(eq(guideItem.id, itemId), eq(guideItem.restaurantId, place.id)),
          ),
    db
      .select({ name: vendor.name })
      .from(vendor)
      .where(eq(vendor.restaurantId, place.id))
      .orderBy(sql`lower(${vendor.name})`)
      .then((rows) => rows.map((v) => v.name)),
  ]);
  if (itemId !== undefined && !item) notFound();

  return (
    // Next can keep a page's client state after it is left, which would show
    // old edits over newly saved values. Keyed on what it loads, the form
    // starts afresh when that changes.
    <ItemForm
      key={JSON.stringify([item, vendors])}
      item={item}
      vendors={vendors}
    />
  );
}
