"use client";

import { type TransitionStartFunction, useState, useTransition } from "react";
import { cn } from "cn";
import { caption, errorText, overline, resetButton } from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import type { GuideItem } from "@/lib/order";
import { SearchItems, byVendor } from "../../guide/guide-list";
import { addLine, pickItem } from "../actions";
import { QuantityControl } from "./quantity";
import type { Line } from "./review";
import { ReviewSheet, SAVE_FAILED, SheetHeading } from "./sheet";

// pick: the guide item a new name was misread from. add: an item the sheet
// doesn't have, such as one on a page that couldn't be read.
export type PickerMode = { kind: "pick"; line: Line } | { kind: "add" };

// The order guide by vendor with its search, to pick an item from: for Pick
// item, any item, one already counted being summed into (pickItem); for Add
// item, those not counted yet, then how many were counted.
export function ItemPicker({
  date,
  mode,
  guide,
  counted,
  open,
  onOpenChange,
}: {
  date: string;
  mode: PickerMode | null;
  guide: GuideItem[];
  // The guide items the count has.
  counted: Set<number>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <ReviewSheet open={open} busy={pending} onOpenChange={onOpenChange}>
      {mode && (
        <Picker
          date={date}
          mode={mode}
          guide={guide}
          counted={counted}
          pending={pending}
          startTransition={startTransition}
          onDone={() => onOpenChange(false)}
        />
      )}
    </ReviewSheet>
  );
}

function Picker({
  date,
  mode,
  guide,
  counted,
  pending,
  startTransition,
  onDone,
}: {
  date: string;
  mode: PickerMode;
  guide: GuideItem[];
  counted: Set<number>;
  pending: boolean;
  startTransition: TransitionStartFunction;
  onDone: () => void;
}) {
  const [query, setQuery] = useState("");
  // Add item's chosen item and its count.
  const [chosen, setChosen] = useState<GuideItem | null>(null);
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | null>(null);

  function run(send: () => Promise<{ error: string } | null>) {
    setError(null);
    startTransition(async () => {
      let result;
      try {
        result = await send();
      } catch {
        // The request itself failed, such as on a dropped connection.
        result = SAVE_FAILED;
      }
      if (result) setError(result.error);
      else onDone();
    });
  }

  const items =
    mode.kind === "add" ? guide.filter((item) => !counted.has(item.id)) : guide;
  const groups = byVendor(items, query);

  const message = error && (
    <p role="alert" className={errorText}>
      {error}
    </p>
  );

  if (chosen) {
    return (
      <>
        <SheetHeading over="Add item" title={chosen.name} />
        <QuantityControl
          name={chosen.name}
          unit={chosen.unit}
          value={quantity}
          onChange={setQuantity}
        />
        {message}
        <Button
          size="cta"
          disabled={pending}
          onClick={() =>
            run(() => addLine({ date, itemId: chosen.id, quantity }))
          }
        >
          Add to count
        </Button>
        <button
          type="button"
          className={cn(resetButton, "self-center")}
          disabled={pending}
          onClick={() => {
            setQuantity(1);
            setError(null);
            setChosen(null);
          }}
        >
          Pick another item
        </button>
      </>
    );
  }

  return (
    <>
      {mode.kind === "pick" ? (
        <SheetHeading
          over="Pick item"
          title={`Which item is “${mode.line.name}”?`}
        />
      ) : (
        <SheetHeading title="Add item" />
      )}
      <SearchItems query={query} onChange={setQuery} />
      {message}
      {guide.length === 0 ? (
        <p className={caption}>Your order guide has no items yet.</p>
      ) : items.length === 0 ? (
        <p className={caption}>Every item in your order guide is counted.</p>
      ) : groups.size === 0 ? (
        <p className={caption}>No items match “{query.trim()}”.</p>
      ) : (
        <div className="flex flex-col">
          {[...groups].map(([vendor, rows]) => (
            <div key={vendor} role="group" aria-label={vendor}>
              <p className={cn(overline, "py-2")}>{vendor}</p>
              {rows.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    mode.kind === "pick"
                      ? run(() =>
                          pickItem({
                            date,
                            lineId: mode.line.id,
                            itemId: item.id,
                          }),
                        )
                      : setChosen(item)
                  }
                  className="flex min-h-15 w-full items-center gap-2.5 border-t py-2 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] leading-[22px] font-semibold">
                      {item.name}
                    </span>
                    <span className={cn(caption, "block text-sm")}>
                      {mode.kind === "pick" && counted.has(item.id)
                        ? `${item.unit} · on your count, adds to it`
                        : item.unit}
                    </span>
                  </span>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </>
  );
}
