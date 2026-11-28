"use client";

import { useEffect, useRef } from "react";
import { cn } from "cn";
import { pane } from "./shared";

// The picked item's pane on Dishes and Recipes. When the address picks an item
// (a list tap, + New, a bookmark), a screen below `lg` (1024px wide) scrolls to
// it, since it sits below the list; from `lg`, where the list sits beside it,
// it stays put. The query mirrors Tailwind's `lg`, where `list` in ./shared.ts
// moves beside the pane. Rendered with the item's id as its key, so each
// item's pane, its form's state included, starts fresh.
//
// Recently visited screens stay mounted but hidden, and their effects run
// again when one is shown again, as on Back; `scrolled` keeps that from
// scrolling a second time, and clears once the address stops picking the item.
export function PickedPane({
  scroll,
  children,
}: {
  scroll: boolean;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);
  useEffect(() => {
    if (!scroll) {
      scrolled.current = false;
      return;
    }
    if (scrolled.current) return;
    scrolled.current = true;
    if (!matchMedia("(min-width: 64rem)").matches) {
      ref.current?.scrollIntoView();
    }
  }, [scroll]);
  return (
    <div ref={ref} className={cn(pane, "scroll-mt-4")}>
      {children}
    </div>
  );
}
