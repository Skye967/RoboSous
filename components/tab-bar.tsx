"use client";

import { Suspense } from "react";
import Link from "next/link";
import { useSelectedLayoutSegments } from "next/navigation";
import {
  BookIcon,
  CalendarIcon,
  ClipboardListIcon,
  ListChecksIcon,
  ShoppingCartIcon,
  StoreIcon,
} from "lucide-react";
import { cn } from "cn";

// Each tab's segment is the first of useSelectedLayoutSegments() on its
// screen, the first segment below the layout; the hook returns [] on the
// layout's own page, which SelectedTabs reads as null.
// Both lists live here because a Server Component layout can't pass the icon
// components to this one as props.
const TABS = {
  prep: [
    { segment: null, href: "/", label: "Today", icon: CalendarIcon },
    {
      segment: "count",
      href: "/count",
      label: "Count",
      icon: ClipboardListIcon,
    },
    { segment: "prep", href: "/prep", label: "Prep", icon: ListChecksIcon },
    // Straight to Sales, the section /restaurant opens, without its redirect
    // (next.config.ts).
    {
      segment: "restaurant",
      href: "/restaurant/sales",
      label: "Restaurant",
      icon: StoreIcon,
    },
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
//
// On a route with a dynamic segment, such as an order guide item, the segment
// is only known at request time, so the bar is prerendered with no tab lit
// and lights its tab when the request arrives.
export function TabBar({ tool }: { tool: keyof typeof TABS }) {
  return (
    <Suspense fallback={<Tabs tool={tool} />}>
      <SelectedTabs tool={tool} />
    </Suspense>
  );
}

function SelectedTabs({ tool }: { tool: keyof typeof TABS }) {
  const [selected = null, deeper] = useSelectedLayoutSegments();
  return <Tabs tool={tool} selected={selected} page={deeper === undefined} />;
}

function Tabs({
  tool,
  selected,
  page = false,
}: {
  tool: keyof typeof TABS;
  // Left out, no tab is lit; null is the layout's own page.
  selected?: string | null;
  // Whether the screen is the tab's own page rather than one below it, such
  // as an order guide item under Guide.
  page?: boolean;
}) {
  return (
    <nav
      aria-label="Main"
      className="sticky bottom-0 flex bg-card px-2 pt-2 pb-[max(1.5rem,env(safe-area-inset-bottom))] shadow-[0_-4px_24px] shadow-foreground/10 print:hidden"
    >
      {TABS[tool].map(({ segment, href, label, icon: Icon }) => {
        const current = segment === selected;
        // Adjust is reached from prep Today and returns to it, so Today stays
        // lit there and is the current item; only the tab's own page is
        // "page".
        const active = current || (segment === null && selected === "adjust");
        return (
          <Link
            key={href}
            href={href}
            aria-current={
              current && page ? "page" : active ? "true" : undefined
            }
            className={cn(
              "flex min-h-14 flex-1 flex-col items-center gap-1 text-[15px] font-medium",
              active ? "text-primary-text" : "text-muted-foreground",
              // The longest label, which outgrows a quarter of the narrowest
              // phones and would widen its tab past the others.
              segment === "restaurant" && "max-[359px]:text-[13px]",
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
