"use client";

import { useLayoutEffect, useState, useTransition } from "react";
import { cn } from "cn";
import { caption, card, outlineButton } from "@/app/(tabs)/shared";
import { ConfirmPanel } from "../confirm-panel";
import { RESET_FAILED, send } from "../shared";
import { resetDemo } from "./actions";

// Reset demo, which asks first: the demo is public, and a reset changes it
// for everyone using it.
export function ResetDemo() {
  const [asking, setAsking] = useState(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Next can keep this card's state when the chef leaves Settings, so the
  // question and its error are dropped on leaving.
  useLayoutEffect(
    () => () => {
      setAsking(false);
      setError(null);
    },
    [],
  );

  if (asking) {
    return (
      <ConfirmPanel
        title="Reset the demo?"
        confirm="Reset demo"
        cancel="Keep it"
        onConfirm={() => {
          setError(null);
          startTransition(async () => {
            const result = await send(resetDemo(), RESET_FAILED.error);
            if (result) setError(result.error);
            else setAsking(false);
          });
        }}
        onCancel={() => {
          setError(null);
          setAsking(false);
        }}
        pending={pending}
        error={error}
      >
        This resets the demo for everyone. The bistro, its sales, the order
        guide and counts, photos included, go back to the sample data, dated
        from today.
      </ConfirmPanel>
    );
  }

  return (
    <section aria-label="Demo" className={cn(card, "gap-3")}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[17px] leading-[22px] font-semibold">Demo</p>
          <p className={caption}>Start over with the sample bistro</p>
        </div>
        <button
          type="button"
          className={cn(outlineButton, "px-4")}
          onClick={() => setAsking(true)}
        >
          Reset demo
        </button>
      </div>
    </section>
  );
}
