"use client";

import { Suspense, use, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { cn } from "cn";
import {
  ChevronDownIcon,
  ChevronRightIcon,
  ShoppingCartIcon,
  SquareCheckBigIcon,
  XIcon,
} from "lucide-react";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { bone, caption, overline, tapTarget } from "@/app/(tabs)/shared";

const row =
  "flex min-h-[76px] items-center gap-3.5 rounded-2xl px-3.5 py-3 text-foreground";
const tile = "flex size-12 shrink-0 items-center justify-center rounded-[13px]";
const name = "block text-lg leading-6 font-bold";
const rowCaption = cn(caption, "block");

// Each tool's status for today, under its name on the sheet: whether prep's
// prep list is built, and whether tonight's count is submitted. Null when
// there is no restaurant or they couldn't be read, which shows no statuses.
export type Status = { prepBuilt: boolean; submitted: boolean } | null;

// The top of order Today: names the tool and opens the sheet of RoboSous
// tools. status is read while the switcher already shows, so the sheet can
// open before it arrives; each row's status line shows a bar until then.
export function ToolSwitcher({ status }: { status: Promise<Status> }) {
  // With cacheComponents, Today stays mounted but hidden after the chef leaves
  // it, keeping this state. The cleanup runs as it hides, so going back (or
  // Back) never finds the sheet open. onNavigate closes it on the tap, so it
  // slides away while the next screen loads rather than vanishing when it
  // shows; the Order link stays on Today, where the cleanup doesn't run.
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  useLayoutEffect(() => () => setOpen(false), []);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        aria-label="RoboSous Order. Switch tool"
        className={cn(
          tapTarget,
          "-mt-3 -ml-1.5 flex min-h-12 items-center gap-2.5 self-start rounded-[14px] py-1.5 pr-3.5 pl-1.5 hover:bg-muted",
        )}
      >
        <span className="flex size-8 items-center justify-center rounded-[9px] bg-primary text-primary-foreground">
          <ShoppingCartIcon className="size-[18px]" strokeWidth={2.2} />
        </span>
        <span className="text-[17px] font-bold tracking-tight">
          <span className="font-medium text-muted-foreground">RoboSous</span>{" "}
          Order
        </span>
        <ChevronDownIcon
          className="size-[18px] text-muted-foreground"
          strokeWidth={2.5}
        />
      </SheetTrigger>

      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="gap-2 pt-2.5 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(2.25rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))]"
      >
        <span
          aria-hidden="true"
          className="mb-1.5 h-[5px] w-10 self-center rounded-full bg-border"
        />
        {/* Close reaches 8px below this row through -my-2 and its tapTarget
            overlay 6px more; pb-1.5 and SheetContent's gap-2 make up those
            14px, keeping the overlay off the Prep link. */}
        <div className="flex items-center justify-between px-1 pb-1.5">
          <SheetTitle className={cn(overline, "font-sans")}>
            Your RoboSous tools
          </SheetTitle>
          <SheetClose
            aria-label="Close"
            className={cn(
              tapTarget,
              "-my-2 -mr-2 flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted",
            )}
          >
            <XIcon className="size-5" strokeWidth={2.5} />
          </SheetClose>
        </div>

        <Link href="/" onNavigate={close} className={cn(row, "border")}>
          <span className={cn(tile, "bg-muted")}>
            <SquareCheckBigIcon className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={name}>Prep</span>
            <span className={rowCaption}>Forecast and prep list</span>
            <Suspense fallback={<span className={statusBar} />}>
              <PrepStatus status={status} />
            </Suspense>
          </span>
          <ChevronRightIcon className="size-[18px] text-muted-foreground" />
        </Link>

        <Link
          href="/order"
          onNavigate={close}
          aria-current="page"
          className={cn(
            row,
            "border-[1.5px] border-primary bg-primary-tint/45",
          )}
        >
          <span className={cn(tile, "bg-primary text-primary-foreground")}>
            <ShoppingCartIcon className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className={name}>Order</span>
            <span className={rowCaption}>Inventory count to order list</span>
            <Suspense fallback={<span className={statusBar} />}>
              <OrderStatus status={status} />
            </Suspense>
          </span>
          <span className="text-sm font-semibold text-primary-text">
            You&apos;re here
          </span>
        </Link>
      </SheetContent>
    </Sheet>
  );
}

// A bar standing in for a status line while it loads, at its height.
const statusBar = cn(bone, "mt-1.5 block h-5 w-36");

function PrepStatus({ status }: { status: Promise<Status> }) {
  const read = use(status);
  if (!read) return null;
  return read.prepBuilt ? (
    <StatusLine className="text-sage-text before:bg-sage">
      Prep list done for today
    </StatusLine>
  ) : (
    <StatusLine className="text-muted-foreground before:bg-muted-foreground">
      Prep list not built yet
    </StatusLine>
  );
}

function OrderStatus({ status }: { status: Promise<Status> }) {
  const read = use(status);
  if (!read) return null;
  return (
    <StatusLine className="text-primary-text before:bg-primary">
      {read.submitted ? "Order list ready" : "Order due tonight"}
    </StatusLine>
  );
}

// A tool's status with a dot before it, colored by className.
function StatusLine({
  className,
  children,
}: {
  className: string;
  children: string;
}) {
  return (
    <span
      className={cn(
        "mt-1.5 flex items-center gap-1.5 text-sm font-semibold before:size-2 before:shrink-0 before:rounded-full",
        className,
      )}
    >
      {children}
    </span>
  );
}
