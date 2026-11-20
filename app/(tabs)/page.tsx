import { Suspense } from "react";
import Link from "next/link";
import { CheckIcon } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import type { Line } from "@/lib/covers";
import {
  forecastTonight,
  getTonight,
  tonightsDate,
  type Tonight as TonightData,
} from "@/lib/tonight";

const card = "flex flex-col rounded-2xl border bg-card p-5 shadow-sm";
const overline =
  "text-[13px] leading-4 font-semibold tracking-[.08em] text-muted-foreground uppercase";
const caption =
  "text-[15px] leading-5 font-medium text-muted-foreground tabular-nums";

const CONDITIONS = {
  clear: "Clear",
  cloudy: "Cloudy",
  rain: "Rain",
  storm: "Storm",
} as const;

// The covers and weather cards' heights while they load.
const FORECAST_CARDS = ["h-56", "h-32"];

export default function Today() {
  return (
    <div className="flex flex-1 flex-col gap-3.5">
      <header className="flex flex-col gap-1">
        <Suspense fallback={<p className="h-4" />}>
          <TonightsDate />
        </Suspense>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Good morning, Chef
        </h1>
      </header>
      <Suspense fallback={<Placeholder cards={[...FORECAST_CARDS, "h-52"]} />}>
        <Tonight />
      </Suspense>
    </div>
  );
}

// "Saturday · March 14". The date is a calendar day, so it is formatted in UTC,
// where yyyy-mm-dd parses to that day's midnight.
async function TonightsDate() {
  const day = new Date(await tonightsDate());
  const part = (options: Intl.DateTimeFormatOptions) =>
    day.toLocaleDateString("en-US", { timeZone: "UTC", ...options });
  return (
    <p className={cn(overline, "font-heading text-primary-text")}>
      {part({ weekday: "long" })} · {part({ month: "long", day: "numeric" })}
    </p>
  );
}

function Placeholder({ cards }: { cards: string[] }) {
  return cards.map((height) => (
    <div key={height} className={cn(card, height)} />
  ));
}

async function Tonight() {
  const tonight = await getTonight();
  if (!tonight) {
    return (
      <p className={caption}>
        No restaurant yet. Load the demo bistro to see tonight.
      </p>
    );
  }

  const { night, recipes, counted, prepListBuilt } = tonight;
  const weatherSaved = night.temp !== null && night.condition !== null;
  const allCounted = recipes > 0 && counted >= recipes;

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
                : allCounted
                  ? "Ready to build"
                  : "Ready after the count"
            }
          />
        </ul>
      </section>

      <Link
        href={prepListBuilt || allCounted ? "/prep" : "/count"}
        className={cn(buttonVariants({ size: "cta" }), "mt-auto")}
      >
        {prepListBuilt
          ? "Open prep list"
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
        <p className="text-[13px] text-muted-foreground">
          Weather data by{" "}
          <a
            href="https://open-meteo.com/"
            className="text-primary-text underline-offset-4 hover:text-primary-text-strong hover:underline"
          >
            Open-Meteo.com
          </a>
        </p>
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
        {done ? (
          <span className="flex size-8 items-center justify-center rounded-full bg-sage">
            <CheckIcon
              aria-hidden="true"
              className="size-5 stroke-3 text-card"
            />
          </span>
        ) : (
          <span className="size-8 rounded-full border-2 border-muted-foreground" />
        )}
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
