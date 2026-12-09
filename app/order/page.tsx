import { Suspense, cache } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { LockIcon } from "lucide-react";
import { cn } from "cn";
import {
  DoneMark,
  NoRestaurant,
  Placeholder,
  caption,
  card,
  chip,
  clockTime,
  dateBar,
  formatDay,
  items,
  outlineButton,
  overline,
  sageChip,
  stickyFooter,
  tapTarget,
} from "@/app/(tabs)/shared";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { businessDate } from "@/lib/business-date";
import { recalcOrderList, vendorBands } from "@/lib/order";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant, prepListBuilt } from "@/lib/tonight";
import { dayCount, dayLines, lastSavedDate, orderLines } from "./count/count";
import { guideItems } from "./guide/guide";
import { type Status, ToolSwitcher } from "./tool-switcher";

// Today's business date, read once per request so the header, the switcher
// and the cards agree across 4am. io() keeps the clock read out of the
// build's prerender.
const businessToday = cache(async () => {
  await io();
  return businessDate(new Date(), TIME_ZONE);
});

// The restaurant, and its count for the date, read once per request for the
// switcher and the cards.
const restaurant = cache(async () => {
  await io();
  return demoRestaurant();
});
const todaysCount = cache(async (restaurantId: number, date: string) => {
  const [count] = await dayCount(db, restaurantId, date);
  return count;
});

// The switcher's statuses, passed to it unawaited so it shows at once. If
// prep's status can't be read, the status lines are left out and the error
// logged, not shown. The date, the restaurant and today's count are the
// cards' reads too, so if one of those fails the page shows its error screen
// anyway.
async function switcherStatus(): Promise<Status> {
  const [date, place] = await Promise.all([businessToday(), restaurant()]);
  if (!place) return null;
  return Promise.all([prepListBuilt(place.id), todaysCount(place.id, date)])
    .then(([prepBuilt, count]) => ({
      prepBuilt,
      submitted: count?.status === "submitted",
    }))
    .catch((error) => {
      console.error("Reading the switcher's statuses failed:", error);
      return null;
    });
}

export default function Today() {
  return (
    <div className="flex flex-1 flex-col gap-3.5">
      <header className="flex flex-col gap-1">
        <ToolSwitcher status={switcherStatus()} />
        <div className="pt-2.5">
          <Suspense fallback={<span className={dateBar} />}>
            <TodaysDate />
          </Suspense>
        </div>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Good evening, Chef
        </h1>
      </header>
      <Suspense fallback={<Placeholder cards={["h-42", "h-50", "h-46"]} />}>
        <Loaded />
      </Suspense>
    </div>
  );
}

// "Tuesday · December 8".
async function TodaysDate() {
  const date = await businessToday();
  return (
    <p className={cn(overline, "font-heading text-primary-text")}>
      {formatDay(date, { weekday: "long" })} ·{" "}
      {formatDay(date, { month: "long", day: "numeric" })}
    </p>
  );
}

async function Loaded() {
  const [date, place] = await Promise.all([businessToday(), restaurant()]);
  if (!place) return <NoRestaurant to="take inventory" />;
  const [count, counted, saved, guide, day] = await Promise.all([
    todaysCount(place.id, date),
    dayLines(place.id, date),
    orderLines(place.id, date),
    guideItems(db, place.id),
    lastSavedDate(place.id, date),
  ]);
  const submitted = count?.status === "submitted";
  const toOrderNow = toOrder(saved, counted);
  const vendors = [...new Set(guide.map((item) => item.vendorName))];

  return (
    <>
      <section
        aria-label="Tonight's order"
        className={cn(card, "pt-3.5 pr-5 pb-2 pl-2")}
      >
        <h2 className={cn(overline, "pb-1 pl-3")}>Tonight&apos;s order</h2>
        <ul>
          <Step
            n={1}
            state={submitted ? "done" : "now"}
            title="Inventory count"
            detail={
              submitted
                ? `${items(counted.length)} counted at ${clockTime(count.updatedAt)}`
                : "Count on your sheet, then snap a photo"
            }
          >
            {submitted && (
              <Link
                href="/order/count/review"
                className={cn(
                  tapTarget,
                  "flex min-h-11 items-center text-[15px] font-semibold text-primary-text hover:text-primary-text-strong",
                )}
              >
                Edit
              </Link>
            )}
          </Step>
          <Step
            n={2}
            state={submitted ? "now" : "later"}
            title="Order list"
            detail={
              !submitted
                ? "Ready after the count"
                : toOrderNow === 0
                  ? "Nothing to order · locks at 4am"
                  : `${items(toOrderNow)} to order · locks at 4am`
            }
          />
        </ul>
      </section>

      <section aria-label="Order guide" className={cn(card, "gap-3 px-5 py-4")}>
        <div className="flex items-center justify-between gap-2">
          <h2 className={overline}>Order guide</h2>
          {guide.length > 0 && <span className={sageChip}>Up to date</span>}
        </div>
        {guide.length > 0 ? (
          <div>
            <p className="text-xl font-semibold tabular-nums">
              {items(guide.length)} · {vendors.length}{" "}
              {vendors.length === 1 ? "vendor" : "vendors"}
            </p>
            <p className={caption}>{vendors.join(" · ")}</p>
          </div>
        ) : (
          <div>
            <p className="text-xl font-semibold">No items yet</p>
            <p className={caption}>Import your order guide to start</p>
          </div>
        )}
        <Link href="/order/guide" className={cn(outlineButton, "text-lg")}>
          Open order guide
        </Link>
      </section>

      <Suspense fallback={<Placeholder cards={["h-46"]} />}>
        <PastDays restaurantId={place.id} date={date} day={day} />
      </Suspense>

      <div className={stickyFooter}>
        <Link
          href={submitted ? "/order/list" : "/order/count"}
          className={buttonVariants({ size: "cta" })}
        >
          {submitted ? "Open order list" : "Take inventory"}
        </Link>
      </div>
    </>
  );
}

// The number of items on a day's order list: the rows of its vendorBands, as
// OrderList's header counts them, leaving out lines at par.
function toOrder(
  saved: Awaited<ReturnType<typeof orderLines>>,
  counted: Awaited<ReturnType<typeof dayLines>>,
) {
  return vendorBands(recalcOrderList(saved, counted)).reduce(
    (n, band) => n + band.rows.length,
    0,
  );
}

// day, the last submitted day before date (undefined if none), with its
// totals; date marks it Yesterday. In its own Suspense boundary because it
// waits on the last day's lines, which the other cards don't need.
async function PastDays({
  restaurantId,
  date,
  day,
}: {
  restaurantId: number;
  date: string;
  day: string | undefined;
}) {
  const [saved, counted] = day
    ? await Promise.all([
        orderLines(restaurantId, day),
        dayLines(restaurantId, day),
      ])
    : [[], []];
  const yesterday = new Date(`${date}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);

  return (
    <section aria-label="Past days" className={cn(card, "gap-3 px-5 py-4")}>
      <div className="flex items-center justify-between gap-2">
        <h2 className={overline}>Past days</h2>
        {day && (
          <span className={cn(chip, "flex items-center gap-1.5 bg-muted")}>
            <LockIcon aria-hidden="true" className="size-3.5 stroke-[2.5]" />
            Saved
          </span>
        )}
      </div>
      {day ? (
        <div>
          <p className="text-lg font-semibold">
            {day === yesterday.toISOString().slice(0, 10) && "Yesterday · "}
            {formatDay(day, {
              weekday: "short",
              month: "short",
              day: "numeric",
            })}
          </p>
          <p className={caption}>
            {items(toOrder(saved, counted))} ordered · {counted.length} counted
          </p>
        </div>
      ) : (
        <p className={caption}>No past days yet</p>
      )}
      <Link href="/order/history" className={cn(outlineButton, "text-lg")}>
        Open history
      </Link>
    </section>
  );
}

// A checklist step: a sage check once done, else its number in a ring,
// terracotta for the step to do now and grey, with a grey title, for one
// that can't start yet.
function Step({
  n,
  state,
  title,
  detail,
  children,
}: {
  n: number;
  state: "done" | "now" | "later";
  title: string;
  detail: string;
  children?: React.ReactNode;
}) {
  return (
    <li className="flex items-center gap-1">
      <span className="flex size-14 shrink-0 items-center justify-center">
        {state === "done" ? (
          <DoneMark done />
        ) : (
          <span
            aria-hidden="true"
            className={cn(
              "flex size-8 items-center justify-center rounded-full border-2 text-[15px] font-bold",
              state === "now"
                ? "border-primary text-primary-text"
                : "border-muted-foreground text-muted-foreground",
            )}
          >
            {n}
          </span>
        )}
      </span>
      <div className="flex-1">
        <p
          className={cn(
            "text-lg font-semibold",
            state === "later" && "text-muted-foreground",
          )}
        >
          {title}
          <span className="sr-only">
            {state === "done" ? ", done" : ", to do"}
          </span>
        </p>
        <p className={caption}>{detail}</p>
      </div>
      {children}
    </li>
  );
}
