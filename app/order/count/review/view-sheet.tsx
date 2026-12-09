"use client";

import { useState } from "react";
import { XIcon } from "lucide-react";
import { cn } from "cn";
import { tapTarget } from "@/app/(tabs)/shared";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";
import { PageImage } from "../page-image";

// View sheet: the count sheet's pages full screen, a page at a time, to
// check the list against. The photo is shown at the screen's width in a
// scrolling box, and zoomed with the phone's own pinch.
export function ViewSheet({
  photos,
  open,
  onOpenChange,
}: {
  photos: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [page, setPage] = useState(0);
  // Opens on the first page each time.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setPage(0);
  }
  const shown = Math.min(page, photos.length - 1);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        // Important over SheetContent's data-[side=bottom]: height and
        // corners, which outrank plain utilities. Its controls draw the
        // usual 50% focus ring in the light color, as --ring (globals.css)
        // assumes light surfaces.
        className="top-0 h-dvh! gap-0 rounded-none! bg-foreground pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pb-[max(1.75rem,env(safe-area-inset-bottom))] pl-[env(safe-area-inset-left)] text-background"
      >
        <div className="flex items-center justify-between gap-3 py-2 pr-3 pl-5">
          <SheetTitle className="text-[17px] font-semibold text-background">
            Your sheet · page {shown + 1} of {photos.length}
          </SheetTitle>
          <SheetClose
            aria-label="Close"
            className={cn(
              tapTarget,
              "flex size-12 items-center justify-center rounded-full bg-background/15 outline-none focus-visible:ring-3 focus-visible:ring-background/50",
            )}
          >
            <XIcon
              aria-hidden="true"
              className="size-[22px]"
              strokeWidth={2.4}
            />
          </SheetClose>
        </div>
        <div className="flex flex-1 items-start justify-center overflow-auto px-4 py-4">
          <PageImage url={photos[shown]} className="h-auto w-full rounded-md" />
        </div>
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <p className="text-sm text-background/70">Pinch to zoom</p>
          {photos.length > 1 && (
            <div
              role="group"
              aria-label="Page"
              className="flex flex-wrap justify-end gap-x-2 gap-y-3"
            >
              {photos.map((url, i) => (
                <button
                  key={url}
                  type="button"
                  aria-pressed={i === shown}
                  onClick={() => setPage(i)}
                  className={cn(
                    tapTarget,
                    "min-h-11 rounded-full border-[1.5px] border-background/35 px-3.5 text-[15px] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-background/50 aria-pressed:border-background aria-pressed:bg-background aria-pressed:text-foreground",
                  )}
                >
                  Page {i + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
