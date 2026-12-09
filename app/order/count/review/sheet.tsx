"use client";

import type { ReactNode } from "react";
import { XIcon } from "lucide-react";
import { cn } from "cn";
import { overline, tapTarget } from "@/app/(tabs)/shared";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";

export const SAVE_FAILED = { error: "Couldn't save. Try again." };

// Review inventory's bottom sheets: a grabber over what's in it, scrolling
// when it's taller than the screen. children start with a SheetHeading.
// While busy, the sheet can't be dismissed, so a save's reply lands on the
// sheet it was sent from rather than closing one opened since.
export function ReviewSheet({
  open,
  busy,
  onOpenChange,
  children,
}: {
  open: boolean;
  busy: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => busy || onOpenChange(next)}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        className="max-h-[92dvh] gap-3.5 overflow-y-auto pt-2.5 pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1.75rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))]"
      >
        <span
          aria-hidden="true"
          className="h-[5px] w-10 shrink-0 self-center rounded-full bg-border"
        />
        {children}
      </SheetContent>
    </Sheet>
  );
}

// A sheet's overline and title, with its close button.
export function SheetHeading({
  over,
  title,
}: {
  over?: string;
  title: string;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="flex flex-col gap-1">
        {over && (
          <p className={cn(overline, "text-primary-text tabular-nums")}>
            {over}
          </p>
        )}
        <SheetTitle className="font-heading text-2xl font-semibold">
          {title}
        </SheetTitle>
      </div>
      <SheetClose
        aria-label="Close"
        className={cn(
          tapTarget,
          "-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted",
        )}
      >
        <XIcon className="size-5" strokeWidth={2.5} />
      </SheetClose>
    </div>
  );
}
