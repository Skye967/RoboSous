"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import { cn } from "cn";
import {
  Jump,
  Stepper,
  caption,
  card,
  chip,
  errorText,
  smallCaption,
} from "@/app/(tabs)/shared";
import { TextField } from "../text-field";
import { saveRestaurant } from "./actions";

// Mirror inputSchema's name and seats caps in ./actions.ts.
const MAX_NAME = 80;
const MAX_SEATS = 999;

async function save(input: Parameters<typeof saveRestaurant>[0]) {
  try {
    return await saveRestaurant(input);
  } catch {
    // The request itself failed, such as on a dropped connection.
    return { error: "Couldn't save. Try again." };
  }
}

export function RestaurantForm({
  name,
  zip,
  seats,
}: {
  name: string;
  zip: string;
  seats: number;
}) {
  return (
    <>
      <p className={smallCaption}>Changes save automatically</p>
      <section className={cn(card, "gap-4")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id="restaurant-name"
            label="Restaurant name"
            saved={name}
            maxLength={MAX_NAME}
            autoComplete="organization"
            invalid="Enter the restaurant's name."
            check={(value) => value.length > 0}
            onSave={(value) => save({ name: value })}
          />
          <TextField
            id="restaurant-zip"
            label="ZIP code for weather"
            saved={zip}
            inputMode="numeric"
            autoComplete="postal-code"
            invalid="Enter a 5-digit ZIP code."
            check={(value) => /^\d{5}$/.test(value)}
            onSave={(value) => save({ zip: value })}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <div>
            <p className="text-[17px] leading-[22px] font-semibold">Services</p>
            <p className={caption}>Which services the app plans prep for</p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <span className={cn(chip, "border-[1.5px] border-dashed bg-card")}>
              Breakfast · Coming soon
            </span>
            <span className={cn(chip, "border-[1.5px] border-dashed bg-card")}>
              Lunch · Coming soon
            </span>
            {/* Mirrors DINNER_START and DINNER_END in lib/weather.ts, as
                Today's weather card does. */}
            <span
              className={cn(
                chip,
                "border-[1.5px] border-primary bg-primary-tint font-semibold text-primary-text-strong",
              )}
            >
              ✓ Dinner · 5–9pm
            </span>
          </div>
        </div>
      </section>
      <Seats saved={seats} />
    </>
  );
}

// Seats save per tap, shown at once and put back with an error if the save
// fails, as on Count.
function Seats({ saved }: { saved: number }) {
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // The latest tap, so an earlier save that returns late can't set or clear
  // the message.
  const taps = useRef(0);
  // A successful save re-renders the page with the saved seats; a failed
  // one is read from saved at once, since React holds the optimistic value
  // until every save under way finishes.
  const [shown, setShown] = useOptimistic(saved);
  const seats = error ? saved : shown;

  function step(to: number) {
    const tap = ++taps.current;
    setError(null);
    startTransition(async () => {
      setShown(to);
      const result = await save({ seats: to });
      if (taps.current === tap) setError(result?.error ?? null);
    });
  }

  return (
    <section aria-label="Seats" className={cn(card, "gap-3")}>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-[17px] leading-[22px] font-semibold">Seats</p>
          <p className={caption}>Dining room capacity</p>
        </div>
        <div className="flex items-center gap-1.5">
          <Jump
            label="Minus 10 seats"
            disabled={seats === 0}
            onClick={() => step(Math.max(0, seats - 10))}
          >
            −10
          </Jump>
          <Stepper
            value={seats}
            fewer="Minus 1 seat"
            more="Plus 1 seat"
            onFewer={seats > 0 ? () => step(seats - 1) : undefined}
            onMore={seats < MAX_SEATS ? () => step(seats + 1) : undefined}
          />
          <Jump
            label="Plus 10 seats"
            disabled={seats >= MAX_SEATS}
            onClick={() => step(Math.min(MAX_SEATS, seats + 10))}
          >
            +10
          </Jump>
        </div>
      </div>
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
    </section>
  );
}
