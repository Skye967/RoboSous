"use client";

import { Button } from "@/components/ui/button";

// Shown in place of a tab's screen when it fails to load, such as when the
// database is unreachable; the layout around it stays: the tab bar, and on a
// Restaurant section its pills. retry() fetches the screen again.
export default function TabError({ retry }: { retry: () => void }) {
  return (
    <div className="flex flex-1 flex-col gap-4">
      <h1 className="font-heading text-3xl font-semibold tracking-tight">
        Couldn&apos;t load this screen
      </h1>
      <p className="text-[15px] leading-5 font-medium text-muted-foreground">
        Something went wrong. Try again in a moment.
      </p>
      <Button size="cta" className="mt-auto" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
