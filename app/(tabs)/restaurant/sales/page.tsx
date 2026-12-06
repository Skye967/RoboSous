import { Suspense } from "react";
import Link from "next/link";
import { and, asc, eq } from "drizzle-orm";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { z } from "zod";
import { cn } from "cn";
import { db } from "@/db";
import { dish, dishSale, serviceForecast, serviceRecord } from "@/db/schema";
import { accuracyRanges } from "@/lib/accuracy";
import { readReport, soldByName } from "@/lib/sales";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant, tonightsDate } from "@/lib/tonight";
import {
  NoRestaurant,
  Placeholder,
  dateBar,
  formatDay,
  overline,
  tapTarget,
} from "@/app/(tabs)/shared";
import { ImportCard, NightForm } from "./sales-night";

export default function Sales({
  searchParams,
}: PageProps<"/restaurant/sales">) {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <Suspense
        fallback={
          <>
            <Header
              title="Sales"
              label={<span className={cn(dateBar, "mx-auto")} />}
            />
            <Placeholder
              cards={[
                "h-20 px-4 py-3",
                "h-56",
                { shape: "stat", className: "h-64" },
                { shape: "rows", className: "h-96" },
              ]}
            />
          </>
        }
      >
        <Night searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

// A night picked with ?night=yyyy-mm-dd; anything else shows the latest.
const nightParam = z.object({ night: z.iso.date().optional() }).catch({});

async function Night({
  searchParams,
}: Pick<PageProps<"/restaurant/sales">, "searchParams">) {
  const { night: asked } = nightParam.parse(await searchParams);
  const [tonight, place] = await Promise.all([
    tonightsDate(),
    demoRestaurant(),
  ]);
  if (!place) {
    return (
      <>
        <Header title="Sales" />
        <NoRestaurant />
      </>
    );
  }

  // Every recorded night, with its forecast covers where one was saved, for
  // the night picker and the accuracy chart.
  const nights = await db
    .select({
      date: serviceRecord.date,
      actual: serviceRecord.covers,
      forecast: serviceForecast.covers,
    })
    .from(serviceRecord)
    .leftJoin(
      serviceForecast,
      and(
        eq(serviceForecast.restaurantId, serviceRecord.restaurantId),
        eq(serviceForecast.date, serviceRecord.date),
        eq(serviceForecast.service, serviceRecord.service),
      ),
    )
    .where(
      and(
        eq(serviceRecord.restaurantId, place.id),
        eq(serviceRecord.service, "dinner"),
      ),
    )
    .orderBy(asc(serviceRecord.date));
  const dates = nights.map((n) => n.date);
  if (dates.length === 0) {
    return (
      <>
        <Header title="Sales" />
        <ImportCard
          date={null}
          title="No sales yet"
          detail="Import the POS sales CSV"
        />
      </>
    );
  }
  const at =
    asked && dates.includes(asked) ? dates.indexOf(asked) : dates.length - 1;
  const date = dates[at];

  const [[record], lines] = await Promise.all([
    db
      .select({
        id: serviceRecord.id,
        serviceReport: serviceRecord.serviceReport,
        reservations: serviceRecord.reservations,
        temp: serviceRecord.temp,
        condition: serviceRecord.condition,
      })
      .from(serviceRecord)
      .where(
        and(
          eq(serviceRecord.restaurantId, place.id),
          eq(serviceRecord.date, date),
          eq(serviceRecord.service, "dinner"),
        ),
      ),
    // In the order they were imported, which an edit doesn't change.
    db
      .select({
        id: dishSale.id,
        posName: dishSale.posName,
        qty: dishSale.qty,
        name: dish.name,
      })
      .from(dishSale)
      .innerJoin(serviceRecord, eq(serviceRecord.id, dishSale.serviceRecordId))
      .leftJoin(dish, eq(dish.id, dishSale.dishId))
      .where(
        and(
          eq(serviceRecord.restaurantId, place.id),
          eq(serviceRecord.date, date),
          eq(serviceRecord.service, "dinner"),
        ),
      )
      .orderBy(asc(dishSale.id)),
  ]);

  const { serviceReport, ...recorded } = record;
  const shown = nights[at];
  const night = {
    ...recorded,
    covers: shown.actual,
    forecastCovers: shown.forecast,
  };
  const pos = readReport(serviceReport);
  const sold = soldByName(pos);
  const yesterday = new Date(`${tonight}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const day = (options: Intl.DateTimeFormatOptions) => formatDay(date, options);

  return (
    <>
      <Header
        title={
          date === yesterday.toISOString().slice(0, 10)
            ? "Last night's sales"
            : "Sales"
        }
        label={`${day({ weekday: "short" })} · ${day({ month: "short", day: "numeric" })} · dinner`}
        earlier={dates[at - 1]}
        later={dates[at + 1]}
      />
      <ImportCard
        date={date}
        title={pos?.file ?? "POS report"}
        detail={[
          pos &&
            `Imported ${new Date(pos.importedAt).toLocaleString("en-US", {
              timeZone: TIME_ZONE,
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}`,
          `${lines.length} ${lines.length === 1 ? "dish" : "dishes"}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
      {/* Keyed on the date and import, so another night, or this night
          imported again, starts afresh, and on the restaurant's createdAt,
          which a reset changes while the seeded import times come back the
          same. */}
      <NightForm
        key={`${place.createdAt.toISOString()} ${date} ${pos?.importedAt}`}
        date={date}
        night={night}
        pos={pos && { covers: pos.covers, reservations: pos.reservations }}
        lines={lines.map((l) => ({
          ...l,
          posQty: sold.get(l.posName.toLowerCase()) ?? null,
        }))}
        accuracy={accuracyRanges(nights.slice(0, at + 1))}
      />
    </>
  );
}

// The night's date between links to the recorded nights either side; an end
// of the list shows its arrow switched off.
function Header({
  title,
  label,
  earlier,
  later,
}: {
  title: string;
  label?: React.ReactNode;
  earlier?: string;
  later?: string;
}) {
  return (
    <header className="flex items-center justify-between gap-2">
      <NightLink date={earlier} label="Earlier night">
        <ChevronLeftIcon aria-hidden="true" className="size-6 stroke-[2.5]" />
      </NightLink>
      <div className="min-w-0 text-center">
        <p className={cn(overline, "h-4 text-primary-text")}>{label}</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          {title}
        </h1>
      </div>
      <NightLink date={later} label="Later night">
        <ChevronRightIcon aria-hidden="true" className="size-6 stroke-[2.5]" />
      </NightLink>
    </header>
  );
}

function NightLink({
  date,
  label,
  children,
}: {
  date?: string;
  label: string;
  children: React.ReactNode;
}) {
  const round =
    "flex size-12 shrink-0 items-center justify-center rounded-full border-[1.5px] bg-card";
  return date ? (
    <Link
      href={`/restaurant/sales?night=${date}`}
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
