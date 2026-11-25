import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { eq, sql } from "drizzle-orm";
import { PlusIcon } from "lucide-react";
import { cn } from "cn";
import {
  NoRestaurant,
  Placeholder,
  caption,
  overline,
} from "@/app/(tabs)/shared";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { guideItem, vendor } from "@/db/schema";
import { demoRestaurant } from "@/lib/tonight";
import { GuideList } from "./guide-list";

export default function OrderGuide() {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>Your items</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Order guide
        </h1>
      </header>
      <Suspense fallback={<Placeholder cards={["h-12", "h-96"]} />}>
        <Guide />
      </Suspense>
    </div>
  );
}

async function Guide() {
  // Keeps the database read out of the build's prerender, so it waits for a
  // request.
  await io();
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="see its order guide" />;

  const items = await db
    .select({
      id: guideItem.id,
      name: guideItem.name,
      unit: guideItem.unit,
      par: guideItem.par,
      vendorName: vendor.name,
    })
    .from(guideItem)
    .innerJoin(vendor, eq(vendor.id, guideItem.vendorId))
    .where(eq(guideItem.restaurantId, place.id))
    .orderBy(sql`lower(${vendor.name})`, sql`lower(${guideItem.name})`);
  const vendors = new Set(items.map((item) => item.vendorName)).size;

  return (
    <>
      <p className={cn(caption, "-mt-2")}>
        {items.length} {items.length === 1 ? "item" : "items"} · {vendors}{" "}
        {vendors === 1 ? "vendor" : "vendors"}
      </p>
      <Link
        href="/order/guide/new"
        className={cn(
          buttonVariants(),
          "h-12 gap-2 rounded-xl text-base font-semibold",
        )}
      >
        <PlusIcon aria-hidden="true" className="size-[18px] stroke-[2.5]" />
        Add item
      </Link>
      <GuideList items={items} />
    </>
  );
}
