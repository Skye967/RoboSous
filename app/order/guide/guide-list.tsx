"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronRightIcon, SearchIcon } from "lucide-react";
import { cn } from "cn";
import { caption, card, overline, textInput } from "@/app/(tabs)/shared";
import type { GuideItem } from "@/lib/order";

// The guide grouped by vendor, filtered by name as the chef types. items come
// sorted by vendor, then name, so each vendor's items are together.
export function GuideList({ items }: { items: GuideItem[] }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const groups = new Map<string, GuideItem[]>();
  for (const item of items) {
    if (!item.name.toLowerCase().includes(q)) continue;
    const group = groups.get(item.vendorName);
    if (group) group.push(item);
    else groups.set(item.vendorName, [item]);
  }

  return (
    <>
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
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-11 flex-1 bg-transparent text-base outline-none"
        />
      </label>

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
