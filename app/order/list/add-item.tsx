"use client";

import {
  type TransitionStartFunction,
  useId,
  useState,
  useTransition,
} from "react";
import { cn } from "cn";
import {
  Stepper,
  caption,
  errorText,
  resetButton,
  textInput,
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import { type GuideItem, MAX_TEXT, PAR_LIMIT, unitWord } from "@/lib/order";
import { ReviewSheet, SAVE_FAILED, SheetHeading } from "../count/review/sheet";
import { ItemRows, SearchItems, byVendor } from "../guide/guide-list";
import { UnitField } from "../guide/item-fields";
import { addItem, addOneOff, saveAmount } from "./actions";

type Result = Awaited<ReturnType<typeof addOneOff>>;

// Add item on the order list: a guide item that wasn't counted or is at par
// (which sets its line's chef amount), picked from the guide by vendor with
// its search, or a one-off not in the guide, under vendor, the band it was
// opened from. Either way with the chef's amount.
export function AddItem({
  date,
  vendor,
  items,
  atParLines,
  open,
  onOpenChange,
}: {
  date: string;
  vendor: string | null;
  // Guide items neither counted nor on the list, and those of lines at par.
  items: GuideItem[];
  // The line of each item at par, by guide item id.
  atParLines: Map<number, number>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <ReviewSheet open={open} busy={pending} onOpenChange={onOpenChange}>
      {vendor !== null && (
        // Keyed so each band's Add item starts afresh.
        <Adder
          key={vendor}
          date={date}
          vendor={vendor}
          items={items}
          atParLines={atParLines}
          pending={pending}
          startTransition={startTransition}
          onDone={() => onOpenChange(false)}
        />
      )}
    </ReviewSheet>
  );
}

function Adder({
  date,
  vendor,
  items,
  atParLines,
  pending,
  startTransition,
  onDone,
}: {
  date: string;
  vendor: string;
  items: GuideItem[];
  atParLines: Map<number, number>;
  pending: boolean;
  startTransition: TransitionStartFunction;
  onDone: () => void;
}) {
  // Two forms can be in the page at once, as Next keeps a hidden screen.
  const id = useId();
  const [query, setQuery] = useState("");
  // The guide item picked, or "one-off" for an item not in the guide.
  const [chosen, setChosen] = useState<GuideItem | "one-off" | null>(null);
  const [amount, setAmount] = useState(1);
  const [name, setName] = useState("");
  const [unit, setUnit] = useState<string | null>(null);
  const [invalid, setInvalid] = useState<{ name?: string; unit?: string }>({});
  const [error, setError] = useState<string | null>(null);

  function run(send: () => Promise<Result>) {
    setError(null);
    startTransition(async () => {
      let result: Result;
      try {
        result = await send();
      } catch {
        // The request itself failed, such as on a dropped connection.
        result = SAVE_FAILED;
      }
      if (!result) onDone();
      else if ("field" in result && result.field === "name") {
        setInvalid({ name: result.error });
      } else setError(result.error);
    });
  }

  function back() {
    setAmount(1);
    setError(null);
    setInvalid({});
    setChosen(null);
  }

  const message = error && (
    <p role="alert" className={errorText}>
      {error}
    </p>
  );
  const amountStepper = (unit: string | null) => (
    <div className="flex items-center gap-2">
      <Stepper
        value={amount}
        spoken={`Order ${amount} ${unit === null ? "" : unitWord(unit, amount)}`.trim()}
        fewer="One less"
        more="One more"
        onFewer={amount > 0 ? () => setAmount(amount - 1) : undefined}
        onMore={
          amount + 1 < PAR_LIMIT ? () => setAmount(amount + 1) : undefined
        }
      />
      {unit !== null && (
        <span aria-hidden="true" className="text-lg font-semibold">
          {unitWord(unit, amount)}
        </span>
      )}
    </div>
  );
  const another = (
    <button
      type="button"
      className={cn(resetButton, "self-center")}
      disabled={pending}
      onClick={back}
    >
      Pick another item
    </button>
  );

  if (chosen === "one-off") {
    return (
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          const found = {
            name: trimmed ? undefined : "Enter the item's name.",
            unit: unit ? undefined : "Pick a unit.",
          };
          setInvalid(found);
          if (found.name || !unit) return;
          run(() => addOneOff({ date, name: trimmed, unit, vendor, amount }));
        }}
        className="flex flex-col gap-3.5"
      >
        <SheetHeading over={`Add item · ${vendor}`} title="Not in your guide" />
        <p className={caption}>For tonight&apos;s order only.</p>
        <div className="flex flex-col gap-2.5">
          <label htmlFor={`${id}-name`} className="text-[15px] font-semibold">
            Name
          </label>
          <input
            id={`${id}-name`}
            type="text"
            value={name}
            maxLength={MAX_TEXT}
            onChange={(event) => {
              setName(event.target.value);
              setInvalid((shown) => ({ ...shown, name: undefined }));
            }}
            aria-invalid={invalid.name ? true : undefined}
            aria-describedby={invalid.name ? `${id}-name-error` : undefined}
            className={cn(textInput, "text-[17px] aria-invalid:border-primary")}
          />
          {invalid.name && (
            <p id={`${id}-name-error`} role="alert" className={errorText}>
              {invalid.name}
            </p>
          )}
        </div>
        <UnitField
          unit={unit}
          invalid={invalid.unit}
          onChange={(u) => {
            setUnit(u);
            setInvalid((shown) => ({ ...shown, unit: undefined }));
          }}
          box="flex flex-col gap-2.5"
        />
        <section aria-label="Amount" className="flex flex-col gap-2.5">
          <p className="text-[15px] font-semibold">Amount</p>
          {amountStepper(unit)}
        </section>
        {message}
        <Button type="submit" size="cta" disabled={pending}>
          Add to order
        </Button>
        {another}
      </form>
    );
  }

  if (chosen) {
    const lineId = atParLines.get(chosen.id);
    return (
      <>
        <SheetHeading over="Add item" title={chosen.name} />
        <p className={caption}>
          {lineId === undefined ? "Not counted" : "At par"} · for tonight&apos;s
          order only.
        </p>
        {amountStepper(chosen.unit)}
        {message}
        <Button
          size="cta"
          disabled={pending}
          onClick={() =>
            run(() =>
              lineId === undefined
                ? addItem({ date, itemId: chosen.id, amount })
                : saveAmount({ date, lineId, amount }),
            )
          }
        >
          Add to order
        </Button>
        {another}
      </>
    );
  }

  const groups = byVendor(items, query);
  return (
    <>
      <SheetHeading title="Add item" />
      <SearchItems query={query} onChange={setQuery} />
      {items.length === 0 ? (
        <p className={caption}>
          Every item in your order guide is on the list.
        </p>
      ) : groups.size === 0 ? (
        <p className={caption}>No items match “{query.trim()}”.</p>
      ) : (
        <ItemRows
          groups={groups}
          disabled={pending}
          detail={(item) =>
            atParLines.has(item.id) ? `At par · ${item.unit}` : item.unit
          }
          onPick={setChosen}
        />
      )}
      <button
        type="button"
        className={cn(resetButton, "self-start")}
        onClick={() => setChosen("one-off")}
      >
        Not in your guide? Add it for tonight
      </button>
    </>
  );
}
