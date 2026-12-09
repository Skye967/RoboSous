import Link from "next/link";
import { cn } from "cn";
import { z } from "zod";
import { items, pill, tapTarget } from "@/app/(tabs)/shared";
import type { By } from "@/lib/history";

// Links, wording and the date History and the past day share; a page file
// exports only its page.

// A date in a history URL, History's ?at= and the past day's. One before
// 2000 holds no saved day, and is refused before it reaches a query:
// z.iso.date takes year 0000, which the database refuses, and period's
// Date.UTC reads years 0 to 99 as 19xx.
export const historyDate = z.iso.date().refine((date) => date >= "2000-01-01");

// The query History and the past day share: ?by= the History view, ?vendor=
// the vendor filter. Each falls back on its own, so a bad one keeps the
// other.
export const historyQuery = z.object({
  by: z.enum(["week", "month"]).catch("week"),
  vendor: z.string().optional().catch(undefined),
});

// A history link's query, leaving out what is the default: "" or "?…".
function search(by: By, at?: string, vendor?: string) {
  const query = new URLSearchParams();
  if (by === "month") query.set("by", by);
  if (at) query.set("at", at);
  if (vendor) query.set("vendor", vendor);
  const text = query.toString();
  return text ? `?${text}` : "";
}

export function historyHref(by: By, at?: string, vendor?: string) {
  return `/order/history${search(by, at, vendor)}`;
}

// A saved day's link, keeping History's view and vendor filter.
export function dayHref(date: string, by: By, vendor?: string) {
  return `/order/history/${date}${search(by, undefined, vendor)}`;
}

// The vendor ?vendor= names, one of vendors in any case, or undefined.
export function pickVendor(vendors: string[], asked: string | undefined) {
  return vendors.find((name) => name.toLowerCase() === asked?.toLowerCase());
}

// A day's order (dayOrder) in a line: its rows from its vendors, "5 items ·
// 2 vendors", or "5 items from Valley Produce" with a vendor picked.
export function orderSummary(
  rows: number,
  vendors: number,
  vendor: string | undefined,
) {
  if (rows === 0) return vendor ? `Nothing from ${vendor}` : "Nothing ordered";
  if (vendor) return `${items(rows)} from ${vendor}`;
  return `${items(rows)} · ${vendors} ${vendors === 1 ? "vendor" : "vendors"}`;
}

// ‹ or › to the period or saved day either side, switched off at an end of
// the history, as Sales' NightLink.
export function StepLink({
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

// The vendor filter: All vendors and each of vendors, the picked one marked
// current. href gives a pill's link, with no name for All vendors.
export function VendorPills({
  label,
  vendors,
  vendor,
  href,
}: {
  label: string;
  vendors: string[];
  vendor: string | undefined;
  href: (name?: string) => string;
}) {
  if (vendors.length === 0) return null;
  return (
    // py-1.5 keeps the pills' tapTarget overlays inside the row, which
    // clips them where it scrolls.
    <nav
      aria-label={label}
      className="-mx-4 flex [scrollbar-width:none] gap-1.5 overflow-x-auto px-4 py-1.5"
    >
      {[undefined, ...vendors].map((name) => (
        <Link
          key={name ?? ""}
          href={href(name)}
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
  );
}
