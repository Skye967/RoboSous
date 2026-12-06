"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckIcon } from "lucide-react";
import { cn } from "cn";
import {
  backTo,
  caption,
  card,
  chip,
  editedChip,
  errorText,
  overline,
  resetButton,
  sageChip,
  section,
  stickyFooter,
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import type { LeftOut } from "@/lib/guide-import";
import type { GuideItem } from "@/lib/order";
import { key, mergeOrderGuide } from "@/lib/order-merge";
import { importGuide } from "../actions";

// The import sorted against the guide (mergeOrderGuide), as importGuide will
// save it: new items, each of which the chef can leave out, items whose unit
// or vendor changes, and a count of the unchanged. leftOut, the rows of a PDF
// or photo that couldn't be imported, are listed under the counts, before any
// item, so the chef sees them before saving. The items are sent spelled as
// shown, so importGuide's merge of them spells them the same. Saving steps
// back to the guide.
export function ImportReview({
  fileName,
  guide,
  items,
  leftOut,
  backLabel,
  onBack,
}: {
  fileName: string;
  guide: GuideItem[];
  items: Omit<GuideItem, "id">[];
  leftOut: LeftOut[];
  backLabel: string;
  onBack: () => void;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // The new items left out, by name ignoring case, as mergeOrderGuide gives
  // each name once.
  const [left, setLeft] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  // Set once the save succeeds, so Save stays off while the guide loads.
  const [done, setDone] = useState(false);

  const { added, updated, unchanged } = mergeOrderGuide(guide, items);
  const before = new Map(guide.map((item) => [item.id, item]));
  const kept = added.filter((item) => !left.has(key(item.name)));
  const changes = kept.length + updated.length;

  function toggle(name: string) {
    setLeft((was) => {
      const next = new Set(was);
      if (!next.delete(key(name))) next.add(key(name));
      return next;
    });
  }

  function save() {
    const path = window.location.pathname;
    setError(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof importGuide>>;
      try {
        result = await importGuide([...kept, ...updated]);
      } catch {
        // The request itself failed, such as on a dropped connection or
        // after a deploy replaced the action.
        result = { error: "Couldn't import. Try again." };
      }
      // The chef may have left while it saved; the save still counts, but
      // neither the error nor the step back applies.
      if (window.location.pathname !== path) return;
      if (result) {
        setError(result.error);
      } else {
        setDone(true);
        backTo(router, "/order/guide");
      }
    });
  }

  return (
    <>
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "truncate text-primary-text")}>
          Import · {fileName}
        </p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Review changes
        </h1>
        <p className={cn(caption, "pt-1")}>
          Matched to your order guide by item name. Your pars stay the same.
        </p>
      </header>

      <div className="flex flex-wrap gap-1.5">
        <span className={cn(editedChip, "font-semibold")}>
          {kept.length} new
        </span>
        <span className={cn(chip, "bg-muted font-semibold text-foreground")}>
          {updated.length} updated
        </span>
        <span className={cn(sageChip, "font-semibold")}>
          {unchanged.length} unchanged
        </span>
      </div>

      {leftOut.length > 0 && (
        <section aria-label="Items left out" className={section}>
          <p className="font-semibold">
            Left out {leftOut.length} {leftOut.length === 1 ? "item" : "items"}{" "}
            that couldn&apos;t be imported
          </p>
          <ul className={cn(caption, "flex flex-col gap-1 break-words")}>
            {leftOut.map(({ name, problem }, i) => (
              <li key={i}>
                {name}: {problem}
              </li>
            ))}
          </ul>
          <p className={caption}>Add or edit them on the order guide.</p>
        </section>
      )}

      {added.length > 0 && (
        <section
          aria-label="New items"
          className={cn(card, "overflow-hidden p-0")}
        >
          <div className="flex items-baseline justify-between gap-3 px-4 pt-3.5 pb-2.5">
            <h2 className="font-heading text-xl font-semibold">New items</h2>
            <p className={caption}>Tap to leave one out</p>
          </div>
          {added.map((item) => {
            const on = !left.has(key(item.name));
            return (
              <button
                key={key(item.name)}
                type="button"
                aria-pressed={on}
                onClick={() => toggle(item.name)}
                className="flex min-h-15 w-full items-center gap-3 border-t px-4 py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-6 shrink-0 items-center justify-center rounded-md",
                    on ? "bg-primary" : "border-2 bg-card",
                  )}
                >
                  {on && (
                    <CheckIcon className="size-4 stroke-[3.5] text-primary-foreground" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span
                    className={cn(
                      "block text-[17px] leading-[22px] font-semibold",
                      !on && "text-muted-foreground line-through",
                    )}
                  >
                    {item.name}
                  </span>
                  <span className={cn(caption, "block text-sm")}>
                    {item.vendorName} · {item.unit} ·{" "}
                    {item.par === null ? "no par" : `par ${item.par}`}
                  </span>
                </span>
              </button>
            );
          })}
        </section>
      )}

      {updated.length > 0 && (
        <section
          aria-label="Updated items"
          className={cn(card, "overflow-hidden p-0")}
        >
          <h2 className="px-4 pt-3.5 pb-2.5 font-heading text-xl font-semibold">
            Updated
          </h2>
          {updated.map((item) => {
            const was = before.get(item.id)!;
            return (
              <div key={item.id} className="border-t px-4 py-2.5">
                <p className="text-[17px] leading-[22px] font-semibold">
                  {item.name}
                </p>
                {was.unit !== item.unit && (
                  <Change label="Unit" from={was.unit} to={item.unit} />
                )}
                {key(was.vendorName) !== key(item.vendorName) && (
                  <Change
                    label="Vendor"
                    from={was.vendorName}
                    to={item.vendorName}
                  />
                )}
              </div>
            );
          })}
        </section>
      )}

      {added.length + updated.length === 0 && (
        <p className={caption}>
          Your order guide already matches{" "}
          {leftOut.length > 0 ? "the rest of this file" : "this file"}.
        </p>
      )}

      <button
        type="button"
        onClick={onBack}
        disabled={pending || done}
        className={cn(resetButton, "self-start disabled:opacity-50")}
      >
        {backLabel}
      </button>

      <div className={stickyFooter}>
        {error && (
          <p role="alert" className={cn(errorText, "mb-2")}>
            {error}
          </p>
        )}
        <Button
          size="cta"
          disabled={changes === 0 || pending || done}
          onClick={save}
        >
          Save {changes} {changes === 1 ? "change" : "changes"}
        </Button>
      </div>
    </>
  );
}

function Change({
  label,
  from,
  to,
}: {
  label: string;
  from: string;
  to: string;
}) {
  return (
    <p className={cn(caption, "text-sm")}>
      {label}: <span className="sr-only">from</span>
      <s>{from}</s> → <span className="sr-only">to</span>
      <span className="font-semibold text-foreground">{to}</span>
    </p>
  );
}
