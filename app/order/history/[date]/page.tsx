import { Suspense } from "react";
import { io } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq, sql } from "drizzle-orm";
import { ChevronLeftIcon, ChevronRightIcon, LockIcon } from "lucide-react";
import { cn } from "cn";
import {
  NoRestaurant,
  Placeholder,
  bandHead,
  caption,
  card,
  items,
  longDay,
  overline,
  resetButton,
  sageChip,
  shortDay,
  shownQuantity,
} from "@/app/(tabs)/shared";
import { db } from "@/db";
import { countLine, inventoryCount, orderLine } from "@/db/schema";
import { businessDate } from "@/lib/business-date";
import { addDays } from "@/lib/history";
import {
  dayOrder,
  guideVendors,
  lastCounts,
  round6,
  sheetBands,
  unitWord,
} from "@/lib/order";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import {
  dayCount,
  dayLines,
  lastSavedDate,
  listVendor,
  nextSavedDate,
  orderLines,
  submittedBefore,
} from "../../count/count";
import { guideItems } from "../../guide/guide";
import {
  StepLink,
  VendorPills,
  dayHref,
  historyDate,
  historyHref,
  historyQuery,
  orderSummary,
  pickVendor,
} from "../links";

// A saved day, read-only: its order list and its inventory, with ‹ › to the
// saved days either side.
export default function PastDay({
  params,
  searchParams,
}: PageProps<"/order/history/[date]">) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <Suspense
        fallback={<Placeholder cards={["h-14", "h-14", "h-90", "h-16"]} />}
      >
        <Loaded params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Loaded({
  params,
  searchParams,
}: PageProps<"/order/history/[date]">) {
  // Keeps the clock and the database out of the build's prerender, so they
  // wait for a request.
  await io();
  const parsed = historyDate.safeParse((await params).date);
  if (!parsed.success) notFound();
  const date = parsed.data;
  // A day not yet locked, today or later, has no past day.
  const today = businessDate(new Date(), TIME_ZONE);
  if (date >= today) notFound();
  // ?by= is the History view to go back to; ?vendor= filters the order list.
  const { by, vendor: asked } = historyQuery.parse(await searchParams);
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="see this day" />;

  // A date with no submitted count (closed, still a draft) has no past day.
  // ‹ and › are the saved days either side, so they skip closed days. What
  // needs another read first, the last count's lines and Last ordered,
  // streams in its own Suspense, as order Today's PastDays does.
  const [[count], older, newer, counted, ordered, guide] = await Promise.all([
    dayCount(db, place.id, date),
    lastSavedDate(place.id, date),
    nextSavedDate(place.id, date, today),
    dayLines(place.id, date),
    orderLines(place.id, date),
    guideItems(db, place.id),
  ]);
  if (count?.status !== "submitted") notFound();

  // The rows History counts for the day: lines at par are left out, and so
  // is a vendor with nothing else, unlike on that night's order list.
  const vendors = guideVendors(guide);
  const vendor = pickVendor(vendors, asked);
  const { bands, rows } = dayOrder(ordered, counted, vendor);

  return (
    <>
      <div className="-mt-2 flex items-center justify-between gap-2">
        <Link
          href={historyHref(by, date, vendor)}
          className={cn(resetButton, "flex items-center gap-1")}
        >
          <ChevronLeftIcon
            aria-hidden="true"
            className="size-[18px] stroke-[2.5]"
          />
          History
        </Link>
        <span className={cn(sageChip, "flex items-center gap-1.5")}>
          <LockIcon aria-hidden="true" className="size-3.5 stroke-[2.5]" />
          Read-only
        </span>
      </div>

      <header className="flex items-center gap-2">
        <StepLink href={older && dayHref(older, by, vendor)} label="Older day">
          <ChevronLeftIcon aria-hidden="true" className="size-5 stroke-[2.5]" />
        </StepLink>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="font-heading text-[26px] leading-8 font-semibold tracking-tight">
            {longDay(date)}
          </h1>
          <p className={cn(caption, "text-sm")}>
            {date === addDays(today, -1) && "Yesterday · "}Locked at 4am
          </p>
        </div>
        <StepLink href={newer && dayHref(newer, by, vendor)} label="Newer day">
          <ChevronRightIcon
            aria-hidden="true"
            className="size-5 stroke-[2.5]"
          />
        </StepLink>
      </header>

      <VendorPills
        label="Show the order from"
        vendors={vendors}
        vendor={vendor}
        href={(name) => dayHref(date, by, name)}
      />

      <Collapsible
        open
        title="Order list"
        summary={orderSummary(rows, bands.length, vendor)}
      >
        {rows === 0 && (
          <div className="flex flex-col gap-0.5 border-t px-4 pt-4 pb-5">
            <p className="font-semibold">
              {vendor
                ? `No order from ${vendor} this day`
                : "Nothing was ordered this day"}
            </p>
            {vendor && (
              <Suspense fallback={null}>
                <LastOrdered
                  restaurantId={place.id}
                  date={date}
                  vendor={vendor}
                />
              </Suspense>
            )}
          </div>
        )}
        {bands.map((band) => (
          <Band
            key={band.vendorName}
            heading={band.vendorName}
            count={band.rows.length}
          >
            {band.rows.map((line) => {
              const amount = line.amountChef ?? line.amountApp;
              return (
                <Row
                  key={line.id}
                  name={line.name}
                  caption={<OrderCaption line={line} />}
                  amount={amount === null ? "—" : String(amount)}
                  unit={amount === null ? "" : unitWord(line.unit, amount)}
                />
              );
            })}
          </Band>
        ))}
      </Collapsible>

      <Collapsible
        title="Inventory"
        summary={`${items(counted.length)} counted`}
      >
        <p className={cn(caption, "px-4 pb-2.5 text-sm")}>
          {older
            ? `Change since the last count, ${shortDay(older)}.`
            : "This is the first saved count."}
        </p>
        <Suspense fallback={null}>
          <Inventory restaurantId={place.id} counted={counted} older={older} />
        </Suspense>
      </Collapsible>
    </>
  );
}

// A card that opens and closes on its title, with a summary beside it, a
// region named by its title. The title is plain text, as a <summary> reads
// as a button, which hides a heading inside it from heading navigation; the
// band heads are the headings.
function Collapsible({
  open,
  title,
  summary,
  children,
}: {
  open?: boolean;
  title: string;
  summary: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-label={title}>
      {/* block: a <details> ignores display: flex in some browsers. */}
      <details
        open={open}
        className={cn(card, "group block overflow-hidden p-0")}
      >
        <summary className="flex min-h-15 cursor-pointer list-none items-center gap-2.5 px-4 py-2.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset [&::-webkit-details-marker]:hidden">
          <ChevronRightIcon
            aria-hidden="true"
            className="size-5 shrink-0 stroke-[2.5] text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none"
          />
          <span className="flex-1 text-lg font-semibold">{title}</span>
          <span className={cn(caption, "text-sm")}>{summary}</span>
        </summary>
        {children}
      </details>
    </section>
  );
}

// A vendor's or sheet heading's lines under a head with their count; lines
// before any sheet heading have no head.
function Band({
  heading,
  count,
  children,
}: {
  heading: string | null;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div
      role={heading === null ? undefined : "group"}
      aria-label={heading ?? undefined}
    >
      {heading !== null && (
        <div className={bandHead}>
          <h2 className={cn(overline, "text-foreground")}>{heading}</h2>
          <p className={cn(caption, "text-sm")}>{items(count)}</p>
        </div>
      )}
      <ul>{children}</ul>
    </div>
  );
}

// A line as Review inventory's rows show one, read-only: its classes copy
// those rows' (app/order/count/review/review.tsx); change them together.
function Row({
  name,
  caption: note,
  amount,
  unit,
}: {
  name: string;
  caption: React.ReactNode;
  amount: string;
  unit: string;
}) {
  return (
    <li className="flex min-h-16 items-center gap-2.5 border-t px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block text-[17px] leading-[22px] font-semibold">
          {name}
        </span>
        {note}
      </span>
      <span className="min-w-9 text-right text-[22px] leading-[26px] font-bold tabular-nums">
        {amount}
      </span>
      <span className="min-w-11 text-[15px] font-medium text-muted-foreground">
        {unit}
      </span>
    </li>
  );
}

// What a line's amount came from, worded as OrderList's Caption words it but
// for two things: it leaves out what Caption asks of the chef, and a line
// the chef added reads Added by you, as a past day isn't tonight.
function OrderCaption({
  line,
}: {
  line: {
    count: number | null;
    par: number | null;
    addedByChef: boolean;
    vendorName: string;
    vendorNameChef: string | null;
  };
}) {
  const moved = line.vendorNameChef ? ` · moved from ${line.vendorName}` : "";
  const from =
    line.count === null
      ? line.addedByChef
        ? "Added by you"
        : "Not counted"
      : line.par === null
        ? `No par · counted ${shownQuantity(line.count)}`
        : `par ${shownQuantity(line.par)} · counted ${shownQuantity(line.count)}`;
  return (
    <span className={cn(caption, "block text-sm")}>
      {from}
      {moved}
    </span>
  );
}

// A count line's change from the last count's line for its item, last
// undefined when the item wasn't counted then. A count in another unit,
// ignoring case, isn't compared: it is shown as it was.
function Change({
  line,
  last,
}: {
  line: { quantity: number; unit: string };
  last: { quantity: number; unit: string } | undefined;
}) {
  const note = cn(caption, "block text-sm");
  if (last === undefined)
    return <span className={note}>Not in the last count</span>;
  if (last.unit.toLowerCase() !== line.unit.toLowerCase()) {
    return (
      <span className={note}>
        Last count {shownQuantity(last.quantity)}{" "}
        {unitWord(last.unit, last.quantity)}
      </span>
    );
  }
  const change = round6(line.quantity - last.quantity);
  if (change === 0) return <span className={note}>No change</span>;
  const n = Math.abs(change);
  return (
    <span
      className={cn(
        note,
        "font-semibold",
        change > 0 ? "text-sage-text" : "text-primary-text-strong",
      )}
    >
      <span aria-hidden="true">{change > 0 ? "▲" : "▼"} </span>
      {shownQuantity(n)} {unitWord(line.unit, n)} {change > 0 ? "more" : "less"}
    </span>
  );
}

// The day's count in the sheet's bands, each line with its change from its
// line in the last saved count, older's (lastCounts).
async function Inventory({
  restaurantId,
  counted,
  older,
}: {
  restaurantId: number;
  counted: Awaited<ReturnType<typeof dayLines>>;
  older: string | undefined;
}) {
  const last = older
    ? lastCounts(counted, await dayLines(restaurantId, older))
    : undefined;
  return sheetBands(counted).map(({ heading, lines }, i) => (
    <Band key={i} heading={heading} count={lines.length}>
      {lines.map((line) => (
        <Row
          key={line.id}
          name={line.name}
          caption={last && <Change line={line} last={last.get(line.id)} />}
          amount={shownQuantity(line.quantity)}
          unit={unitWord(line.unit, line.quantity)}
        />
      ))}
    </Band>
  ));
}

// "Last ordered Tue, Nov 17.", for a vendor the day has no row from;
// nothing when no earlier day has one.
async function LastOrdered({
  restaurantId,
  date,
  vendor,
}: {
  restaurantId: number;
  date: string;
  vendor: string;
}) {
  const day = await lastOrderedFrom(restaurantId, date, vendor);
  if (!day) return null;
  return (
    <p className={cn(caption, "text-sm")}>Last ordered {shortDay(day)}.</p>
  );
}

// The latest saved day before date with a row from vendor, as the past day
// would show it: the vendor's order lines, listed under it (listVendor), with
// the count line of the same name ignoring case to recalc them by, as
// recalcOrderList pairs them, run through dayOrder a day at a time, newest
// first. Not bounded: it reads at most the vendor's lines of every saved
// day, and LastOrdered streams after the page.
async function lastOrderedFrom(
  restaurantId: number,
  date: string,
  vendor: string,
) {
  const lines = await db
    .select({
      date: inventoryCount.businessDate,
      name: orderLine.name,
      vendorName: orderLine.vendorName,
      vendorNameChef: orderLine.vendorNameChef,
      par: orderLine.par,
      amountChef: orderLine.amountChef,
      countAtEdit: orderLine.countAtEdit,
      quantity: countLine.quantity,
    })
    .from(orderLine)
    .innerJoin(
      inventoryCount,
      eq(orderLine.inventoryCountId, inventoryCount.id),
    )
    .leftJoin(
      countLine,
      and(
        eq(countLine.inventoryCountId, orderLine.inventoryCountId),
        eq(sql`lower(${countLine.name})`, sql`lower(${orderLine.name})`),
      ),
    )
    .where(
      and(
        submittedBefore(restaurantId, date),
        eq(sql`lower(${listVendor})`, sql`lower(${vendor})`),
      ),
    )
    .orderBy(desc(inventoryCount.businessDate));
  for (const [day, group] of Map.groupBy(lines, (l) => l.date)) {
    const counts = group.flatMap((l) =>
      l.quantity === null ? [] : [{ name: l.name, quantity: l.quantity }],
    );
    if (dayOrder(group, counts).rows > 0) return day;
  }
  return undefined;
}
