import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { ClipboardListIcon } from "lucide-react";
import { cn } from "cn";
import {
  NoRestaurant,
  Placeholder,
  caption,
  card,
  formatDay,
  overline,
  stickyFooter,
} from "@/app/(tabs)/shared";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { businessDate } from "@/lib/business-date";
import { recalcOrderList, vendorBands } from "@/lib/order";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { dayCount, dayLines, orderLines } from "../count/count";
import { guideItems } from "../guide/guide";
import { OrderList } from "./order-list";

export default function OrderListPage() {
  return (
    <Suspense fallback={<Placeholder cards={["h-22", "h-96"]} />}>
      <Loaded />
    </Suspense>
  );
}

async function Loaded() {
  // Keeps the clock and the database out of the build's prerender, so they
  // wait for a request.
  await io();
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="see the order list" />;
  const date = businessDate(new Date(), TIME_ZONE);
  const [[count], counted, guide, saved] = await Promise.all([
    dayCount(db, place.id, date),
    dayLines(place.id, date),
    guideItems(db, place.id),
    orderLines(place.id, date),
  ]);
  if (count?.status !== "submitted") return <Empty date={date} />;

  // The app's amounts as the count is now, and whether a chef's amount was
  // set against another count (recalcOrderList).
  const lines = recalcOrderList(saved, counted);
  // Guide items neither counted nor added to the list: the not-counted note,
  // and what Add item offers.
  const listed = new Set(
    [...counted, ...lines].flatMap((l) => l.guideItemId ?? []),
  );
  const addable = guide.filter((item) => !listed.has(item.id));
  // Change vendor offers the guide's vendors and any the day's lines have,
  // such as a one-off's, their own as well as the chef's, so a line can
  // always go back to its own.
  const vendors = new Map<string, string>();
  for (const name of [
    ...guide.map((item) => item.vendorName),
    ...lines.map((l) => l.vendorName),
    ...lines.flatMap((l) => l.vendorNameChef ?? []),
  ]) {
    if (!vendors.has(name.toLowerCase())) vendors.set(name.toLowerCase(), name);
  }

  // Keyed as Review is, so a new business day, or a count a reset cleared,
  // starts the screen afresh.
  return (
    <OrderList
      key={`${place.createdAt.toISOString()} ${date}`}
      date={date}
      bands={vendorBands(lines)}
      addable={addable}
      vendors={[...vendors.values()]}
    />
  );
}

// Before tonight's count is submitted there is no order list.
function Empty({ date }: { date: string }) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>
          {formatDay(date, { weekday: "long", month: "short", day: "numeric" })}
        </p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Order list
        </h1>
      </header>
      <section
        aria-label="No order list yet"
        className={cn(card, "items-center gap-2.5 px-5 py-7 text-center")}
      >
        <span className="flex size-16 items-center justify-center rounded-full bg-muted">
          <ClipboardListIcon
            aria-hidden="true"
            className="size-[30px] text-muted-foreground"
          />
        </span>
        <p className="text-xl font-semibold">No order list yet</p>
        <p className={caption}>
          Take inventory first. Your order list is made from tonight&apos;s
          count.
        </p>
      </section>
      <div className={stickyFooter}>
        <Link href="/order/count" className={buttonVariants({ size: "cta" })}>
          Take inventory
        </Link>
      </div>
    </div>
  );
}
