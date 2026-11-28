"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { cn } from "cn";
import { pill } from "../shared";

// Each section's segment is what useSelectedLayoutSegment() returns on its
// screen, the first segment below app/(tabs)/restaurant/layout.tsx.
const SECTIONS = [
  { segment: "sales", label: "Sales" },
  { segment: "dishes", label: "Dishes" },
  { segment: "recipes", label: "Recipes" },
  { segment: "settings", label: "Settings" },
] as const;

// The sections as pills: on a phone they share the row's width, smaller on
// the narrowest so "Settings" still fits its share; from md each is its own
// width, left-aligned. `pill`'s checked look keys on a radio inside it, so the
// marked one repeats `choice`'s has-checked: classes on aria-current; change
// them together.
export function RestaurantLinks() {
  const selected = useSelectedLayoutSegment();
  return SECTIONS.map(({ segment, label }) => (
    <Link
      key={segment}
      href={`/restaurant/${segment}`}
      aria-current={segment === selected ? "page" : undefined}
      className={cn(
        pill,
        "flex-1 px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-[359px]:px-1 max-[359px]:text-sm md:flex-none md:px-3.5",
        "aria-[current=page]:border-2 aria-[current=page]:border-primary aria-[current=page]:bg-primary-tint aria-[current=page]:text-primary-text-strong",
      )}
    >
      {label}
    </Link>
  ));
}
