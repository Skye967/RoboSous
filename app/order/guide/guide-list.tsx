"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRightIcon, SearchIcon } from "lucide-react";
import { cn } from "cn";
import { caption, card, overline, textInput } from "@/app/(tabs)/shared";
import type { GuideItem } from "@/lib/order";

// Items grouped by vendor, those whose name has query in it, ignoring case.
// items come sorted by vendor, then name, so each vendor's items are
// together.
export function byVendor<T extends Pick<GuideItem, "name" | "vendorName">>(
  items: T[],
  query: string,
) {
  const q = query.trim().toLowerCase();
  const groups = new Map<string, T[]>();
  for (const item of items) {
    if (!item.name.toLowerCase().includes(q)) continue;
    const group = groups.get(item.vendorName);
    if (group) group.push(item);
    else groups.set(item.vendorName, [item]);
  }
  return groups;
}

// The guide grouped by vendor, filtered by name as the chef types.
export function GuideList({ items }: { items: GuideItem[] }) {
  const [query, setQuery] = useState("");
  const groups = byVendor(items, query);

  return (
    <>
      <SearchItems query={query} onChange={setQuery} />

      {items.length === 0 ? (
        <p className={caption}>No items yet. Add your first one.</p>
      ) : groups.size === 0 ? (
        <p className={caption}>No items match “{query.trim()}”.</p>
      ) : (
        <section
          aria-label="Items by vendor"
          className={cn(card, "overflow-hidden p-0")}
        >
          {[...groups].map(([vendor, rows]) => (
            <div key={vendor} role="group" aria-label={vendor}>
              <div className="flex items-center justify-between gap-3 bg-muted px-4 py-2.5">
                <p className={cn(overline, "text-foreground")}>{vendor}</p>
                <p className={cn(caption, "text-sm")}>
                  {rows.length} {rows.length === 1 ? "item" : "items"}
                </p>
              </div>
              {rows.map((item) => (
                <Link
                  key={item.id}
                  href={`/order/guide/${item.id}`}
                  className="flex min-h-15 items-center gap-2.5 border-t px-4 py-2 hover:bg-background"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] leading-[22px] font-semibold">
                      {item.name}
                    </span>
                    <span className={cn(caption, "block text-sm")}>
                      {item.unit}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "text-[15px] tabular-nums",
                      item.par === null
                        ? "font-medium text-muted-foreground"
                        : "font-semibold",
                    )}
                  >
                    {item.par === null ? "No par" : `par ${item.par}`}
                  </span>
                  <ChevronRightIcon
                    aria-hidden="true"
                    className="size-[18px] text-muted-foreground"
                  />
                </Link>
              ))}
            </div>
          ))}
        </section>
      )}
    </>
  );
}

// The guide's search field, filtering items by name as the chef types.
export function SearchItems({
  query,
  onChange,
}: {
  query: string;
  onChange: (query: string) => void;
}) {
  return (
    <label
      className={cn(
        textInput,
        "flex items-center gap-2 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
      )}
    >
      <SearchIcon
        aria-hidden="true"
        className="size-[18px] text-muted-foreground"
      />
      <span className="sr-only">Search items</span>
      <input
        type="search"
        placeholder="Search items"
        value={query}
        onChange={(event) => onChange(event.target.value)}
        className="min-h-11 flex-1 bg-transparent text-base outline-none"
      />
    </label>
  );
}

// Items to pick from under their vendors (byVendor), as Review inventory's
// and the order list's Add item list them; detail is each item's caption.
export function ItemRows({
  groups,
  disabled,
  detail,
  onPick,
}: {
  groups: Map<string, GuideItem[]>;
  disabled: boolean;
  detail: (item: GuideItem) => string;
  onPick: (item: GuideItem) => void;
}) {
  return (
    <div className="flex flex-col">
      {[...groups].map(([vendor, rows]) => (
        <div key={vendor} role="group" aria-label={vendor}>
          <p className={cn(overline, "py-2")}>{vendor}</p>
          {rows.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={disabled}
              onClick={() => onPick(item)}
              className="flex min-h-15 w-full items-center gap-2.5 border-t py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <span className="min-w-0 flex-1">
                <span className="block text-[17px] leading-[22px] font-semibold">
                  {item.name}
                </span>
                <span className={cn(caption, "block text-sm")}>
                  {detail(item)}
                </span>
              </span>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
