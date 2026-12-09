import { Suspense } from "react";
import Link from "next/link";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { z } from "zod";
import { cn } from "cn";
import {
  NoRestaurant,
  Placeholder,
  caption,
  card,
  formatDay,
  items,
  overline,
  pill,
  resetButton,
  tapTarget,
} from "@/app/(tabs)/shared";
import { db } from "@/db";
import { countLine, inventoryCount, orderLine } from "@/db/schema";
import { businessDate } from "@/lib/business-date";
import { periodStart } from "@/lib/accuracy";
import { type By, addDays, period } from "@/lib/history";
import { recalcOrderList, vendorBands } from "@/lib/order";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { dayCount, submittedBefore } from "../count/count";
import { guideItems } from "../guide/guide";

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

// ?by=month for the month view, ?at= a day in the period, ?vendor= the
// vendor filter. Each falls back on its own, so a bad one keeps the others.
// An at before 2000 falls back too: Date.UTC reads years 0 to 99 as 19xx,
// and a year before 0 makes a date the database refuses.
const params = z.object({
  by: z.enum(["week", "month"]).catch("week"),
  at: z.iso
    .date()
    .refine((date) => date >= "2000-01-01")
    .optional()
    .catch(undefined),
  vendor: z.string().optional().catch(undefined),
});

// A history link, leaving out what is the default.
function historyHref(by: By, at?: string, vendor?: string) {
  const query = new URLSearchParams();
  if (by === "month") query.set("by", by);
  if (at) query.set("at", at);
  if (vendor) query.set("vendor", vendor);
  const search = query.toString();
  return search ? `/order/history?${search}` : "/order/history";
}

type Day =
  | { date: string; kind: "today"; href: string }
  | { date: string; kind: "closed" }
  | { date: string; kind: "saved"; items: number; vendors: number };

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
  const vendors = [...new Set(guide.map((item) => item.vendorName))];
  const vendor = vendors.find(
    (name) => name.toLowerCase() === asked.vendor?.toLowerCase(),
  );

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
      // A day's totals as order Today counts them: the rows of its
      // vendorBands, leaving out lines at par.
      const bands = vendorBands(
        recalcOrderList(
          ordered.filter((l) => l.date === date),
          counted.filter((l) => l.date === date),
        ),
      ).filter(
        (band) =>
          band.rows.length > 0 &&
          (!vendor || band.vendorName.toLowerCase() === vendor.toLowerCase()),
      );
      if (vendor && bands.length === 0) continue;
      days.push({
        date,
        kind: "saved",
        items: bands.reduce((n, band) => n + band.rows.length, 0),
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
            className="flex min-h-11 flex-1 items-center justify-center rounded-[10px] text-[15px] font-semibold text-muted-foreground capitalize outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-[current=page]:bg-card aria-[current=page]:text-foreground aria-[current=page]:shadow-sm"
          >
            {b}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-2">
        <PeriodLink
          href={earlier && historyHref(by, earlier, vendor)}
          label={`Previous ${by}`}
        >
          <ChevronLeftIcon aria-hidden="true" className="size-5 stroke-[2.5]" />
        </PeriodLink>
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
        <PeriodLink
          href={later && historyHref(by, later, vendor)}
          label={`Next ${by}`}
        >
          <ChevronRightIcon
            aria-hidden="true"
            className="size-5 stroke-[2.5]"
          />
        </PeriodLink>
      </div>

      {vendors.length > 0 && (
        // py-1.5 keeps the pills' tapTarget overlays inside the row, which
        // clips them where it scrolls.
        <nav
          aria-label="Show days with an order from"
          className="-mx-4 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 py-1.5"
        >
          {[undefined, ...vendors].map((name) => (
            <Link
              key={name ?? ""}
              href={historyHref(by, asked.at, name)}
              aria-current={name === vendor ? "page" : undefined}
              className={cn(
                pill,
                "shrink-0 whitespace-nowrap",
                "aria-[current=page]:border-2 aria-[current=page]:border-primary aria-[current=page]:bg-primary-tint aria-[current=page]:text-primary-text-strong",
              )}
            >
              {name ?? "All vendors"}
            </Link>
          ))}
        </nav>
      )}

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
              ` History starts ${formatDay(first, { weekday: "short", month: "short", day: "numeric" })}.`}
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

// ‹ or › to the period either side, switched off at an end of the history,
// as Sales' NightLink.
function PeriodLink({
  href,
  label,
  children,
}: {
  href?: string;
  label: string;
  children: React.ReactNode;
}) {
  const round =
    "flex size-11 shrink-0 items-center justify-center rounded-full bg-muted";
  return href ? (
    <Link
      href={href}
      aria-label={label}
      className={cn(
        round,
        tapTarget,
        "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
      )}
    >
      {children}
    </Link>
  ) : (
    <span aria-hidden="true" className={cn(round, "opacity-35")}>
      {children}
    </span>
  );
}

// A day's row: its date tile, its name and its totals. Today's links to
// where tonight's count or order list is.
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
  const tile = (
    <span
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
        {title}
      </span>
      <span className={cn(caption, "block text-sm", subClass)}>{sub}</span>
    </span>
  );

  if (day.kind === "today") {
    return (
      <li className="border-t first:border-t-0">
        <Link
          href={day.href}
          className={cn(
            row,
            "bg-primary-tint/50 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset",
          )}
        >
          {tile}
          {text("In progress · locks at 4am", "text-primary-text")}
          <ChevronRightIcon
            aria-hidden="true"
            className="size-[18px] text-muted-foreground"
          />
        </Link>
      </li>
    );
  }
  return (
    <li
      className={cn(
        row,
        "border-t first:border-t-0",
        day.kind === "closed" && "text-muted-foreground",
      )}
    >
      {tile}
      {day.kind === "closed"
        ? text("Closed · nothing saved")
        : text(
            day.items === 0
              ? "Nothing ordered"
              : vendor
                ? `${items(day.items)} from ${vendor}`
                : `${items(day.items)} · ${day.vendors} ${day.vendors === 1 ? "vendor" : "vendors"}`,
          )}
    </li>
  );
}
