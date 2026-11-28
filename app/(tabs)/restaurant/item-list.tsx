"use client";

import { useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDownIcon } from "lucide-react";
import { cn } from "cn";
import { overline, smallCaption } from "@/app/(tabs)/shared";
import { NewItem } from "./new-item";
import { list } from "./shared";

const listItem =
  "flex min-h-14 flex-col justify-center gap-0.5 rounded-xl px-3 py-2 aria-[current=page]:bg-primary-tint aria-[current=page]:text-primary-text-strong";

// Dishes' or Recipes' list, closed to one bar naming the picked item, with
// "+ New" beside it; tapping the bar opens every item, each at hrefPrefix
// followed by its id. A newly picked item, by a tap, + New or Back, closes it,
// so a tap on another item leaves it open until that item's form shows; a tap
// on the picked one closes it at once. A tap also moves focus to the bar,
// which stays mounted, before the tapped line goes. Recently visited screens
// stay mounted but hidden, and the layout effect's cleanup runs as one hides,
// so going back never finds it open.
export function ItemList({
  label,
  items,
  picked,
  hrefPrefix,
  create,
}: {
  label: string;
  items: { id: number; name: string; summary: string }[];
  picked: number | undefined;
  hrefPrefix: string;
  create: () => Promise<{ id: number } | { error: string }>;
}) {
  const bar = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(picked);
  if (picked !== shown) {
    setShown(picked);
    setOpen(false);
  }
  useLayoutEffect(() => () => setOpen(false), []);
  const name = items.find((i) => i.id === picked)?.name;

  return (
    <section aria-label={label} className={list}>
      <div className="flex min-h-14 flex-wrap items-center justify-end gap-2">
        {name !== undefined && (
          <button
            ref={bar}
            type="button"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="flex min-h-14 min-w-0 flex-1 items-center gap-2 rounded-xl pl-3 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className={overline}>{label}</span>
            <span aria-hidden="true" className="text-muted-foreground">
              ·
            </span>
            <span className="truncate font-semibold">{name}</span>
            <ChevronDownIcon
              className={cn(
                "size-[18px] shrink-0 text-muted-foreground",
                open && "rotate-180",
              )}
              strokeWidth={2.5}
            />
          </button>
        )}
        <NewItem create={create} hrefPrefix={hrefPrefix} />
      </div>
      {open &&
        items.map((i) => (
          <Link
            key={i.id}
            href={`${hrefPrefix}${i.id}`}
            onNavigate={() => {
              bar.current?.focus();
              if (i.id === picked) setOpen(false);
            }}
            aria-current={i.id === picked ? "page" : undefined}
            className={listItem}
          >
            <span className="font-semibold">{i.name}</span>
            <span className={smallCaption}>{i.summary}</span>
          </Link>
        ))}
    </section>
  );
}
