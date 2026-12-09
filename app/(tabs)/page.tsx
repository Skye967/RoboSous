import { Suspense } from "react";
import Link from "next/link";
import { cn } from "cn";
import { switcherStatus } from "@/app/order/today";
import { ToolSwitcher } from "@/components/tool-switcher";
import { buttonVariants } from "@/components/ui/button";
import type { Line } from "@/lib/covers";
import {
  forecastTonight,
  getTonight,
  tonightsDate,
  type Tonight as TonightData,
} from "@/lib/tonight";
import {
  CONDITIONS,
  DoneMark,
  NoRestaurant,
  Placeholder,
  WeatherCredit,
  dateBar,
  caption,
  card,
  formatDay,
  outlineButton,
  overline,
} from "./shared";

// The covers and weather cards' shapes and heights while they load.
const FORECAST_CARDS = [
  { shape: "stat", className: "h-72" },
  { shape: "stat", className: "h-32" },
] as const;

export default function Today() {
  return (
    <div className="flex flex-1 flex-col gap-3.5">
      <header className="flex flex-col gap-1">
        <ToolSwitcher tool="prep" status={switcherStatus()} />
        <div className="pt-2.5">
          <Suspense fallback={<div className={dateBar} />}>
            <TonightsDate />
          </Suspense>
        </div>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Good morning, Chef
        </h1>
      </header>
      <Suspense
        fallback={
          <Placeholder
            cards={[...FORECAST_CARDS, { shape: "rows", className: "h-52" }]}
          />
        }
      >
        <Tonight />
      </Suspense>
    </div>
  );
}

// "Saturday · March 14".
async function TonightsDate() {
  const date = await tonightsDate();
  return (
    <p className={cn(overline, "font-heading text-primary-text")}>
      {formatDay(date, { weekday: "long" })} ·{" "}
      {formatDay(date, { month: "long", day: "numeric" })}
    </p>
  );
}

async function Tonight() {
  const tonight = await getTonight();
  if (!tonight) return <NoRestaurant />;

  const { night } = tonight;
  const prepListBuilt = tonight.prepListId !== null;
  const recipes = tonight.recipes.length;
  const counted = tonight.recipes.filter((r) => r.amount !== null).length;
  const weatherSaved = night.temp !== null && night.condition !== null;
  const allCounted = recipes > 0 && counted >= recipes;
  // buildPrepList needs tonight's saved covers, which Adjust saves once it
  // has bookings and a walk-in number.
  const needsCovers = allCounted && night.covers === null;

  return (
    <>
      <Suspense fallback={<Placeholder cards={FORECAST_CARDS} />}>
        <Forecast tonight={tonight} />
      </Suspense>

      <section
        aria-label="This morning"
        className={cn(card, "pt-3.5 pr-5 pb-2 pl-2")}
      >
        <h2 className={cn(overline, "pb-1 pl-3")}>This morning</h2>
        <ul>
          <Step
            done={weatherSaved && night.booked !== null}
            title="Reservations & weather"
            detail={
              night.booked === null
                ? "Enter tonight's bookings"
                : weatherSaved
                  ? `${night.booked} booked · ${night.temp}° ${night.condition}`
                  : `${night.booked} booked · weather to enter`
            }
          />
          <Step
            done={allCounted}
            title="Count on hand"
            detail={
              recipes === 0
                ? "No recipes yet"
                : `${counted} of ${recipes} recipes counted`
            }
          />
          <Step
            done={prepListBuilt}
            title="Prep list"
            detail={
              prepListBuilt
                ? "Built"
                : needsCovers
                  ? "Set tonight's covers first"
                  : allCounted
                    ? "Ready to build"
                    : "Ready after the count"
            }
          />
        </ul>
      </section>

      <Link
        href={prepListBuilt ? "/prep" : needsCovers ? "/adjust" : "/count"}
        className={cn(buttonVariants({ size: "cta" }), "mt-auto")}
      >
        {prepListBuilt
          ? "Open prep list"
          : needsCovers
            ? "Adjust tonight"
            : allCounted
              ? "Build prep list"
              : counted > 0
                ? "Continue count"
                : "Start count"}
      </Link>
    </>
  );
}

// The covers and weather cards, in their own Suspense boundary because they
// may wait on the weather fetch while the checklist doesn't.
async function Forecast({ tonight }: { tonight: TonightData }) {
  const { covers, weather } = await forecastTonight(tonight);
  const shown = [
    weather.temp !== null && `${weather.temp}°`,
    weather.condition !== null && CONDITIONS[weather.condition],
  ].filter(Boolean);
  const hasWeather = shown.length > 0;

  return (
    <>
      <section aria-label="Tonight's anticipated covers" className={card}>
        <h2 className={overline}>Tonight&apos;s anticipated covers</h2>
        <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1.5">
          <Figure
            line={covers.reserved}
            label="reserved"
            missing="Enter bookings"
          />
          <Operator>+</Operator>
          <Figure
            line={covers.walkIns}
            label="walk-ins"
            missing="No history yet"
          />
          <Operator>=</Operator>
          <Figure line={covers.covers} label="covers" total />
        </div>
        <Link href="/adjust" className={cn(outlineButton, "mt-3 text-lg")}>
          Adjust tonight
        </Link>
      </section>

      <section aria-label="Weather" className={cn(card, "gap-3 px-5 py-4")}>
        <div className="flex items-center justify-between gap-2">
          {/* Mirrors lib/weather.ts's DINNER_START and DINNER_END. */}
          <h2 className={overline}>Weather · dinner 5–9pm</h2>
          {hasWeather && (
            <span className={cn(caption, "rounded-full bg-muted px-3 py-1")}>
              {weather.source}
            </span>
          )}
        </div>
        {hasWeather ? (
          <p className="text-xl font-semibold tabular-nums">
            {shown.join(" · ")}
          </p>
        ) : (
          <p className={caption}>Couldn&apos;t load the weather.</p>
        )}
        <WeatherCredit />
      </section>
    </>
  );
}

function Figure({
  line,
  label,
  missing,
  total = false,
}: {
  line: Line | null;
  label: string;
  missing?: string;
  total?: boolean;
}) {
  return (
    <div>
      <p
        className={cn(
          "text-[38px] leading-11 font-bold tracking-tight tabular-nums",
          !line ? "text-muted-foreground" : total && "text-primary-text",
        )}
      >
        {line ? line.value : "—"}
      </p>
      <p className="text-lg font-semibold">{label}</p>
      {!total && <p className={caption}>{line ? line.reason : missing}</p>}
    </div>
  );
}

function Operator({ children }: { children: string }) {
  return (
    <p
      aria-hidden="true"
      className="pt-2 text-xl font-semibold text-muted-foreground"
    >
      {children}
    </p>
  );
}

function Step({
  done,
  title,
  detail,
}: {
  done: boolean;
  title: string;
  detail: string;
}) {
  return (
    <li className="flex items-center gap-1">
      <span className="flex size-14 shrink-0 items-center justify-center">
        <DoneMark done={done} />
      </span>
      <div>
        <p
          className={cn(
            "text-lg font-semibold",
            done && "text-muted-foreground",
          )}
        >
          {title}
          <span className="sr-only">{done ? ", done" : ", to do"}</span>
        </p>
        <p className={caption}>{detail}</p>
      </div>
    </li>
  );
}
