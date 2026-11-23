"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import {
  BookIcon,
  CalendarIcon,
  ChartColumnIcon,
  ClipboardListIcon,
  ListChecksIcon,
  ShoppingCartIcon,
} from "lucide-react";
import { cn } from "cn";

// Each tab's segment is what useSelectedLayoutSegment() returns on its screen:
// null on the layout's own page, else the first segment below the layout.
// Both lists live here because a Server Component layout can't pass the icon
// components to this one as props.
const TABS = {
  prep: [
    { segment: null, href: "/", label: "Today", icon: CalendarIcon },
    { segment: "prep", href: "/prep", label: "Prep", icon: ListChecksIcon },
    {
      segment: "count",
      href: "/count",
      label: "Count",
      icon: ClipboardListIcon,
    },
    { segment: "sales", href: "/sales", label: "Sales", icon: ChartColumnIcon },
  ],
  order: [
    { segment: null, href: "/order", label: "Today", icon: CalendarIcon },
    {
      segment: "count",
      href: "/order/count",
      label: "Count",
      icon: ClipboardListIcon,
    },
    {
      segment: "list",
      href: "/order/list",
      label: "Order",
      icon: ShoppingCartIcon,
    },
    { segment: "guide", href: "/order/guide", label: "Guide", icon: BookIcon },
  ],
} as const;

// Rendered from app/(tabs)/layout.tsx and app/order/layout.tsx, so the segment
// is the one below the tool's layout. `stickyFooter` in app/(tabs)/shared.tsx
// sits just above this bar, offset by its height (pt-2, the min-h-14 links and
// its pb); change them together.
export function TabBar({ tool }: { tool: keyof typeof TABS }) {
  const selected = useSelectedLayoutSegment();

  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 flex bg-card px-2 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_24px] shadow-foreground/10 print:hidden"
    >
      {TABS[tool].map(({ segment, href, label, icon: Icon }) => {
        const current = segment === selected;
        // Adjust is reached from prep Today and returns to it, so Today stays
        // lit there and is the current item, but only the exact page is "page".
        const active = current || (segment === null && selected === "adjust");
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
