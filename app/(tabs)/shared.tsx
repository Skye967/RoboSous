import { MinusIcon, PlusIcon } from "lucide-react";
import { cn } from "cn";

// Classes, labels and pieces shared by the prep Today, Adjust and Count screens.
// The order tool's switcher (app/order/tool-switcher.tsx) uses `overline` and
// `caption` too, so a change to either shows in its sheet.

export const card = "flex flex-col rounded-2xl border bg-card p-5 shadow-sm";
// A card holding one thing to edit, as on Adjust and Count.
export const section = cn(card, "gap-2.5 px-4 py-3.5");
export const overline =
  "text-[13px] leading-4 font-semibold tracking-[.08em] text-muted-foreground uppercase";
export const caption =
  "text-[15px] leading-5 font-medium text-muted-foreground tabular-nums";

export const CONDITIONS = {
  clear: "Clear",
  cloudy: "Cloudy",
  rain: "Rain",
  storm: "Storm",
} as const;

// Part of a yyyy-mm-dd date, such as its weekday. The date is a calendar day,
// so it is formatted in UTC, where yyyy-mm-dd parses to that day's midnight.
export function formatDay(date: string, options: Intl.DateTimeFormatOptions) {
  return new Date(date).toLocaleDateString("en-US", {
    timeZone: "UTC",
    ...options,
  });
}

// What a screen shows before the demo bistro is loaded.
export function NoRestaurant() {
  return (
    <p className={caption}>
      No restaurant yet. Load the demo bistro to see tonight.
    </p>
  );
}

// Empty cards standing in while a screen loads, one per height class.
export function Placeholder({ cards }: { cards: string[] }) {
  return cards.map((height) => (
    <div key={height} className={cn(card, height)} />
  ));
}

// The value with − and + either side. Leaving out onFewer or onMore is how
// counts stop at 0 and at a cap. spoken, when set, is announced in place of the
// shown value. Its buttons need handlers to do anything, so it is rendered from
// client components.
export function Stepper({
  value,
  unit = "",
  spoken,
  fewer,
  more,
  onFewer,
  onMore,
}: {
  value: number | null;
  unit?: string;
  spoken?: string;
  fewer: string;
  more: string;
  onFewer?: () => void;
  onMore?: () => void;
}) {
  const round =
    "flex size-14 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={fewer}
        disabled={!onFewer}
        onClick={onFewer}
        className={cn(round, "bg-muted")}
      >
        <MinusIcon aria-hidden="true" className="size-6 stroke-[2.5]" />
      </button>
      <span
        aria-live="polite"
        className="min-w-16 text-center text-[26px] leading-[30px] font-bold tracking-tight tabular-nums"
      >
        <span aria-hidden={spoken !== undefined || undefined}>
          {value === null ? "—" : `${value}${unit}`}
        </span>
        {spoken !== undefined && <span className="sr-only">{spoken}</span>}
      </span>
      <button
        type="button"
        aria-label={more}
        disabled={!onMore}
        onClick={onMore}
        className={cn(round, "bg-primary-tint")}
      >
        <PlusIcon
          aria-hidden="true"
          className="size-6 stroke-[2.5] text-primary"
        />
      </button>
    </div>
  );
}
