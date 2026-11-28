"use client";

import { useState } from "react";
import { cn } from "cn";
import { type AccuracyRanges, type Kind, periodStart } from "@/lib/accuracy";
import {
  caption,
  card,
  choice,
  formatDay,
  overline,
  sageChip,
  smallCaption,
} from "@/app/(tabs)/shared";

// A night's bar shows its day of the month under the weekday, since a night
// with no forecast is skipped and the same weekday can show twice.
const KINDS: Record<
  Kind,
  { label: string; unit: string; bar: (start: string) => string }
> = {
  nights: {
    label: "Nights",
    unit: "night",
    bar: (start) =>
      `${formatDay(start, { weekday: "short" })}\n${formatDay(start, { day: "numeric" })}`,
  },
  weeks: {
    label: "Weeks",
    unit: "week",
    bar: (start) => formatDay(start, { month: "short", day: "numeric" }),
  },
  months: {
    label: "Months",
    unit: "month",
    bar: (start) => formatDay(start, { month: "short" }),
  },
};

const percent = (accuracy: number) => Math.round(accuracy * 100);

// "Last 6 weeks with a forecast", or for months that hold every night,
// "Since you started · Oct to Nov".
function rangeNote(ranges: AccuracyRanges, kind: Kind) {
  const { bars } = ranges[kind];
  if (kind !== "months" || !ranges.allMonths) {
    const { unit } = KINDS[kind];
    const n = bars.length;
    return `Last ${n === 1 ? unit : `${n} ${unit}s`} with a forecast`;
  }
  const first = KINDS.months.bar(bars[0].start);
  const last = KINDS.months.bar(bars.at(-1)!.start);
  return `Since you started · ${bars.length === 1 ? first : `${first} to ${last}`}`;
}

// A bar's height maps 60–100% onto 4–64px, so the nights that matter, near
// the top, differ visibly; anything at or below 60% shows as a stub.
function barHeight(accuracy: number) {
  return 4 + Math.max(0, (percent(accuracy) - 60) / 40) * 60;
}

// How close the saved forecast came to recorded covers, by Nights, Weeks or
// Months up to date, the shown night. ranges is null until some night up to
// it has both a forecast and covers. night is the shown night's own
// accuracy, null without a forecast or covers.
export function AccuracyCard({
  ranges,
  night,
  date,
}: {
  ranges: AccuracyRanges | null;
  night: number | null;
  date: string;
}) {
  return (
    <section
      aria-label="Forecast accuracy"
      className={cn(card, "gap-2 px-5 py-4")}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className={overline}>Forecast accuracy</h2>
        {night !== null && (
          <span className={sageChip}>{percent(night)}% this night</span>
        )}
      </div>
      {ranges ? (
        <Chart ranges={ranges} date={date} />
      ) : (
        <p className={caption}>
          No forecasts to compare yet. A night shows here once it has a saved
          forecast and its sales.
        </p>
      )}
    </section>
  );
}

// The bar of the period holding date, the shown night, is drawn solid. In
// Weeks and Months that bar can exist when the night has no forecast of its
// own, and so no chip; in Nights such a night has no bar.
function Chart({ ranges, date }: { ranges: AccuracyRanges; date: string }) {
  const [kind, setKind] = useState<Kind>("weeks");
  const range = ranges[kind];
  const shown = periodStart[kind](date);
  const bars = range.bars.map((b) => ({
    ...b,
    label: KINDS[kind].bar(b.start),
  }));
  return (
    <>
      <fieldset className="grid grid-cols-3 gap-1.5">
        <legend className="sr-only">Accuracy range</legend>
        {(Object.keys(KINDS) as Kind[]).map((k) => (
          <label key={k} className={cn(choice, "min-h-11")}>
            <input
              type="radio"
              name="accuracy-range"
              value={k}
              checked={kind === k}
              onChange={() => setKind(k)}
              className="sr-only"
            />
            {KINDS[k].label}
          </label>
        ))}
      </fieldset>
      <p className={smallCaption}>
        {rangeNote(ranges, kind)} · average {percent(range.average)}%
      </p>
      <div
        role="img"
        aria-label={`Accuracy by ${KINDS[kind].unit}: ${bars
          .map((b) => `${b.label.replace("\n", " ")} ${percent(b.accuracy)}%`)
          .join(", ")}`}
        className="flex gap-2 pt-1.5"
      >
        {bars.map((b) => (
          <div
            key={b.start}
            className="flex flex-1 flex-col items-center gap-1"
          >
            <div className="flex h-[88px] w-full flex-col items-center justify-end gap-1">
              <span className={cn(smallCaption, "font-bold text-foreground")}>
                {percent(b.accuracy)}%
              </span>
              <div
                className={cn(
                  "w-full rounded-t-md rounded-b-xs",
                  b.start === shown ? "bg-sage" : "bg-sage/40",
                )}
                style={{ height: barHeight(b.accuracy) }}
              />
            </div>
            <span
              className={cn(smallCaption, "text-center whitespace-pre-line")}
            >
              {b.label}
            </span>
          </div>
        ))}
      </div>
    </>
  );
}
