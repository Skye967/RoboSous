import { Suspense } from "react";
import Link from "next/link";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { cn } from "cn";
import {
  NoRestaurant,
  Placeholder,
  caption,
  card,
  formatDay,
  overline,
  resetButton,
  shortDay,
  tapTarget,
} from "@/app/(tabs)/shared";
import { db } from "@/db";
import { countLine, inventoryCount, orderLine } from "@/db/schema";
import { businessDate } from "@/lib/business-date";
import { periodStart } from "@/lib/accuracy";
import { type By, addDays, period } from "@/lib/history";
import { dayOrder, guideVendors } from "@/lib/order";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { dayCount, submittedBefore } from "../count/count";
import { guideItems } from "../guide/guide";
import {
  StepLink,
  VendorPills,
  dayHref,
  historyDate,
  historyHref,
  historyQuery,
  orderSummary,
  pickVendor,
} from "./links";

export default function History({ searchParams }: PageProps<"/order/history">) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <Link
        href="/order"
        className={cn(resetButton, "-mt-2 flex items-center gap-1 self-start")}
      >
        <ChevronLeftIcon
          aria-hidden="true"
          className="size-[18px] stroke-[2.5]"
        />
        Today
      </Link>
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>
          Saved at 4am each day
        </p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          History
        </h1>
      </header>
      <Suspense
        fallback={<Placeholder cards={["h-13 p-1", "h-14", "h-14", "h-90"]} />}
      >
        <Loaded searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

// historyQuery's ?by= and ?vendor=, and ?at= a day in the period, which
// falls back on its own too, as does an at before 2000 (historyDate).
const params = historyQuery.extend({
  at: historyDate.optional().catch(undefined),
});

type Day =
  | { date: string; kind: "today"; href: string }
  | { date: string; kind: "closed" }
  | {
      date: string;
      kind: "saved";
      href: string;
      items: number;
      vendors: number;
    };

async function Loaded({
  searchParams,
}: Pick<PageProps<"/order/history">, "searchParams">) {
  const asked = params.parse(await searchParams);
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="see the history" />;
  const today = businessDate(new Date(), TIME_ZONE);
  const { by } = asked;
  const {
    from,
    to,
    back,
    later,
    earlier: previous,
  } = period(by, asked.at ?? today, today);

  // Every saved day, oldest first (a year is about 365 short rows), and the
  // period's saved lines, for each day's totals.
  const inPeriod = and(
    submittedBefore(place.id, today),
    gte(inventoryCount.businessDate, from),
    lte(inventoryCount.businessDate, to),
  );
  const [saved, guide, [count], counted, ordered] = await Promise.all([
    db
      .select({ date: inventoryCount.businessDate })
      .from(inventoryCount)
      .where(submittedBefore(place.id, today))
      .orderBy(asc(inventoryCount.businessDate)),
    guideItems(db, place.id),
    dayCount(db, place.id, today),
    db
      .select({
        date: inventoryCount.businessDate,
        name: countLine.name,
        quantity: countLine.quantity,
      })
      .from(countLine)
      .innerJoin(
        inventoryCount,
        eq(countLine.inventoryCountId, inventoryCount.id),
      )
      .where(inPeriod),
    db
      .select({
        date: inventoryCount.businessDate,
        name: orderLine.name,
        vendorName: orderLine.vendorName,
        vendorNameChef: orderLine.vendorNameChef,
        par: orderLine.par,
        amountChef: orderLine.amountChef,
        countAtEdit: orderLine.countAtEdit,
      })
      .from(orderLine)
      .innerJoin(
        inventoryCount,
        eq(orderLine.inventoryCountId, inventoryCount.id),
      )
      .where(inPeriod),
  ]);
  const savedDates = new Set(saved.map((c) => c.date));
  const first = saved[0]?.date;
  // ‹ goes no further back than the period holding the first saved day.
  const earlier = first !== undefined && from > first ? previous : undefined;

  // The guide's vendors, which stay the same from period to period. A day's
  // own vendor, a one-off's or one the chef changed it to, isn't offered.
  const vendors = guideVendors(guide);
  const vendor = pickVendor(vendors, asked.vendor);
  const countedOn = Map.groupBy(counted, (l) => l.date);
  const orderedOn = Map.groupBy(ordered, (l) => l.date);

  // Newest first, from today or the period's end back to its start or the
  // first saved day; with no saved day, today alone, if the period holds it. A day in between with
  // no submitted count, a draft left unsubmitted included, is closed. With a
  // vendor picked, only saved days that order from it.
  const days: Day[] = [];
  const last = to < today ? to : today;
  const stop = first === undefined ? today : first > from ? first : from;
  for (let date = last; date >= stop; date = addDays(date, -1)) {
    if (date === today) {
      if (!vendor) {
        days.push({
          date,
          kind: "today",
          href: count?.status === "submitted" ? "/order/list" : "/order/count",
        });
      }
    } else if (savedDates.has(date)) {
      const { bands, rows } = dayOrder(
        orderedOn.get(date) ?? [],
        countedOn.get(date) ?? [],
        vendor,
      );
      if (vendor && rows === 0) continue;
      days.push({
        date,
        kind: "saved",
        href: dayHref(date, by, vendor),
        items: rows,
        vendors: bands.length,
      });
    } else if (!vendor) {
      days.push({ date, kind: "closed" });
    }
  }

  // The month view in Monday to Sunday weeks, each headed by its days in the
  // month; the week view in one card. Map.groupBy keeps the days' order.
  const groups = Map.groupBy(days, (day) =>
    by === "month" ? periodStart.weeks(day.date) : from,
  );
  const savedShown = days.filter((d) => d.kind === "saved").length;

  return (
    <>
      <nav
        aria-label="Show by"
        className="flex gap-1 rounded-[14px] bg-muted p-1"
      >
        {(["week", "month"] as const).map((b) => (
          <Link
            key={b}
            href={historyHref(b, undefined, vendor)}
            aria-current={b === by ? "page" : undefined}
            className={cn(
              tapTarget,
              "flex min-h-11 flex-1 items-center justify-center rounded-[10px] text-[15px] font-semibold text-muted-foreground capitalize outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-sm",
            )}
          >
            {b}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-2">
        <StepLink
          href={earlier && historyHref(by, earlier, vendor)}
          label={`Previous ${by}`}
        >
          <ChevronLeftIcon aria-hidden="true" className="size-5 stroke-[2.5]" />
        </StepLink>
        <div className="min-w-0 flex-1 text-center">
          <p className="font-heading text-[22px] leading-7 font-semibold">
            {rangeLabel(by, from, to)}
          </p>
          <p className={cn(caption, "text-sm")}>
            {rangeSub(by, back)}
            {vendor &&
              savedShown > 0 &&
              ` · ${savedShown} ${savedShown === 1 ? "day" : "days"} with ${vendor}`}
          </p>
        </div>
        <StepLink
          href={later && historyHref(by, later, vendor)}
          label={`Next ${by}`}
        >
          <ChevronRightIcon
            aria-hidden="true"
            className="size-5 stroke-[2.5]"
          />
        </StepLink>
      </div>

      <VendorPills
        label="Show days with an order from"
        vendors={vendors}
        vendor={vendor}
        href={(name) => historyHref(by, asked.at, name)}
      />

      {days.length === 0 && (
        <section
          className={cn(card, "items-center gap-1.5 px-5 py-7 text-center")}
        >
          <p className="text-lg font-semibold">
            {vendor ? `No orders from ${vendor}` : "Nothing saved"}
          </p>
          <p className={caption}>
            Nothing this {by}.
            {!vendor &&
              first !== undefined &&
              ` History starts ${shortDay(first)}.`}
            {earlier && " Try the ‹ button to look further back."}
          </p>
          {/* A period before the first saved day, or before today's with
              none saved, has nothing to show and ‹ off: this leads to where
              the history starts. */}
          {to < (first ?? today) && (
            <Link
              href={historyHref(by, first, vendor)}
              className={cn(resetButton, "mt-1")}
            >
              {first === undefined
                ? `Show this ${by}`
                : `Show the first saved ${by}`}
            </Link>
          )}
        </section>
      )}

      {[...groups].map(([start, group]) => {
        const head = by === "month" ? weekHead(start, from, to) : undefined;
        return (
          <section
            key={start}
            aria-label={head ?? rangeLabel(by, from, to)}
            className="flex flex-col gap-3"
          >
            {head && <h2 className={cn(overline, "px-1 pt-1.5")}>{head}</h2>}
            <ul className={cn(card, "overflow-hidden p-0")}>
              {group.map((day) => (
                <DayRow
                  key={day.date}
                  day={day}
                  today={today}
                  vendor={vendor}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

// "Nov 13 – 19", "Oct 30 – Nov 5" or "November 2026".
function rangeLabel(by: By, from: string, to: string) {
  if (by === "month")
    return formatDay(from, { month: "long", year: "numeric" });
  return spanLabel(from, to);
}

function spanLabel(from: string, to: string) {
  const short = (date: string) =>
    formatDay(date, { month: "short", day: "numeric" });
  if (from === to) return short(from);
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${short(from)} – ${Number(to.slice(8))}`
    : `${short(from)} – ${short(to)}`;
}

// How far back the period is from today's, back weeks or months (period).
function rangeSub(by: By, back: number) {
  if (by === "week") {
    if (back === 0) return "Last 7 days";
    return back === 1 ? "The 7 days before" : `${back} weeks back`;
  }
  if (back === 0) return "This month";
  return back === 1 ? "Last month" : `${back} months back`;
}

// A week's heading in the month view: its days within the month.
function weekHead(start: string, from: string, to: string) {
  const end = addDays(start, 6);
  return spanLabel(start > from ? start : from, end < to ? end : to);
}

// A day's row: its date tile, its name and its totals. Today's links to
// where tonight's count or order list is, and a saved day's to its past day.
function DayRow({
  day,
  today,
  vendor,
}: {
  day: Day;
  today: string;
  vendor: string | undefined;
}) {
  const yesterday = addDays(today, -1);
  const title =
    day.kind === "today"
      ? "Today"
      : day.date === yesterday
        ? "Yesterday"
        : formatDay(day.date, { weekday: "long" });
  // The tile is hidden from screen readers, which read the date before the
  // title instead, "Nov 17, Tuesday", except on today's row, titled Today.
  // Before, so its digits never run into a caption starting with a number.
  const tile = (
    <span
      aria-hidden="true"
      className={cn(
        "flex h-13 w-12 shrink-0 flex-col items-center justify-center rounded-xl",
        day.kind === "today" && "border-[1.5px] border-primary bg-card",
        day.kind === "saved" && "bg-muted",
        day.kind === "closed" && "border-[1.5px] border-dashed",
      )}
    >
      <span
        className={cn(
          "text-[11px] leading-3.5 font-bold tracking-[.06em] uppercase",
          day.kind === "today" ? "text-primary-text" : "text-muted-foreground",
        )}
      >
        {formatDay(day.date, { weekday: "short" })}
      </span>
      <span className="text-xl leading-6 font-bold tabular-nums">
        {Number(day.date.slice(8))}
      </span>
    </span>
  );
  const row = "flex min-h-17 items-center gap-3.5 px-4 py-2";
  const text = (sub: React.ReactNode, subClass?: string) => (
    <span className="min-w-0 flex-1">
      <span className="block text-[17px] leading-[22px] font-semibold">
        {day.kind !== "today" && (
          <span className="sr-only">
            {formatDay(day.date, { month: "short", day: "numeric" })},{" "}
          </span>
        )}
        {title}
      </span>
      <span className={cn(caption, "block text-sm", subClass)}>{sub}</span>
    </span>
  );

  if (day.kind === "closed") {
    return (
      <li
        className={cn(row, "border-t text-muted-foreground first:border-t-0")}
      >
        {tile}
        {text("Closed · nothing saved")}
      </li>
    );
  }
  return (
    <li className="border-t first:border-t-0">
      <Link
        href={day.href}
        className={cn(
          row,
          "outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
          day.kind === "today" && "bg-primary-tint/50",
        )}
      >
        {tile}
        {day.kind === "today"
          ? text("In progress · locks at 4am", "text-primary-text")
          : text(orderSummary(day.items, day.vendors, vendor))}
        <ChevronRightIcon
          aria-hidden="true"
          className="size-[18px] text-muted-foreground"
        />
      </Link>
    </li>
  );
}
