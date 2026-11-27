"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { cn } from "cn";

// Each section's segment is what useSelectedLayoutSegment() returns on its
// screen, the first segment below app/setup/layout.tsx.
const SECTIONS = [
  { segment: "dishes", label: "Dishes" },
  { segment: "recipes", label: "Recipes" },
  { segment: "restaurant", label: "Restaurant" },
] as const;

export function SetupLinks() {
  const selected = useSelectedLayoutSegment();
  return SECTIONS.map(({ segment, label }) => (
    <Link
      key={segment}
      href={`/setup/${segment}`}
      aria-current={segment === selected ? "page" : undefined}
      className={cn(
        "flex min-h-12 items-center rounded-xl px-3",
        segment === selected
          ? "bg-primary-tint font-semibold text-primary-text-strong"
          : "font-medium",
      )}
    >
      {label}
    </Link>
  ));
}
