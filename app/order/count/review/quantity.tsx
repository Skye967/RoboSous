"use client";

import { cn } from "cn";
import { Stepper, caption, pill, quarters } from "@/app/(tabs)/shared";
import { PAR_LIMIT, round6, unitWord } from "@/lib/order";

const PARTS = [
  [0.25, "¼"],
  [0.5, "½"],
  [0.75, "¾"],
] as const;

// A count as written: to the quarter as cooks write it ("1½"), or, read off
// the sheet as something else, as it was read, never rounded to a number the
// chef didn't write.
export function shownQuantity(n: number) {
  return Number.isInteger(n * 4) ? quarters(n) : String(n);
}

// A count's − and + steppers, a whole unit at a time, and its ¼ ½ ¾
// partials, which set the part of a unit, or clear it when tapped again. A
// count read as another fraction keeps it through the steppers until a
// partial is picked.
export function QuantityControl({
  name,
  unit,
  value,
  onChange,
}: {
  name: string;
  unit: string;
  value: number;
  onChange: (value: number) => void;
}) {
  const whole = Math.floor(value);
  const part = round6(value - whole);
  const word = unitWord(unit, value);
  return (
    <>
      <div className="flex items-center gap-2">
        <Stepper
          value={shownQuantity(value)}
          spoken={`${shownQuantity(value)} ${word}`}
          fewer={`One less ${name}`}
          more={`One more ${name}`}
          onFewer={
            value > 0
              ? () => onChange(Math.max(0, round6(value - 1)))
              : undefined
          }
          // Stops under PAR_LIMIT, as ItemFields' par stepper does;
          // count_line_quantity itself has no cap.
          onMore={
            value + 1 < PAR_LIMIT
              ? () => onChange(round6(value + 1))
              : undefined
          }
        />
        <span aria-hidden="true" className="text-lg font-semibold">
          {word}
        </span>
      </div>
      <div
        role="group"
        aria-label={`Partial ${unit}`}
        // min-w-12 and gap-2 put the buttons 56px center to center, so their
        // tapTarget overlays don't overlap. The aria-pressed: classes copy
        // `choice`'s has-checked: ones, as CountForm's partials do; change
        // them together.
        className="flex items-center gap-2"
      >
        <span className={caption}>Partial</span>
        {PARTS.map(([p, label]) => (
          <button
            key={p}
            type="button"
            aria-pressed={part === p}
            onClick={() => onChange(round6(whole + (part === p ? 0 : p)))}
            className={cn(
              pill,
              "min-w-12 px-2.5 aria-pressed:border-2 aria-pressed:border-primary aria-pressed:bg-primary-tint aria-pressed:text-primary-text-strong",
            )}
          >
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
