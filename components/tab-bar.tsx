"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import {
  CalendarIcon,
  ChartColumnIcon,
  ClipboardListIcon,
  ListChecksIcon,
} from "lucide-react";
import { cn } from "cn";

const tabs = [
  { href: "/", label: "Today", icon: CalendarIcon },
  { href: "/prep", label: "Prep", icon: ListChecksIcon },
  { href: "/count", label: "Count", icon: ClipboardListIcon },
  { href: "/sales", label: "Sales", icon: ChartColumnIcon },
] as const;

// Rendered from app/(tabs)/layout.tsx, so the segment is the one below that layout.
// CountForm's sticky footer sits just above this bar, offset by its height
// (pt-2, the min-h-14 links and its pb); change them together.
export function TabBar() {
  const selected = useSelectedLayoutSegment();

  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 flex bg-card px-2 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_24px] shadow-foreground/10"
    >
      {tabs.map(({ href, label, icon: Icon }) => {
        const current = href === `/${selected ?? ""}`;
        // Adjust is reached from Today and returns to it, so Today stays lit
        // there and is the current item, but only the exact page is "page".
        const active = current || (href === "/" && selected === "adjust");
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : active ? "true" : undefined}
            className={cn(
              "flex min-h-14 flex-1 flex-col items-center gap-1 text-[15px] font-medium",
              active ? "text-primary-text" : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "flex rounded-xl px-4 py-0.5",
                active && "bg-primary-tint text-primary",
              )}
            >
              <Icon className="size-6" />
            </span>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
