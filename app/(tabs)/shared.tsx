import { cn } from "cn";

// Classes, labels and pieces shared by the prep Today and Adjust screens. The
// order tool's switcher (app/order/tool-switcher.tsx) uses `overline` and
// `caption` too, so a change to either shows in its sheet.

export const card = "flex flex-col rounded-2xl border bg-card p-5 shadow-sm";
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

// Empty cards standing in while a screen loads, one per height class.
export function Placeholder({ cards }: { cards: string[] }) {
  return cards.map((height) => (
    <div key={height} className={cn(card, height)} />
  ));
}
