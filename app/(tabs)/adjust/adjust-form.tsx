"use client";

import { useLayoutEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MinusIcon, PlusIcon } from "lucide-react";
import { cn } from "cn";
import { Button } from "@/components/ui/button";
import { forecastCovers } from "@/lib/covers";
import { CONDITIONS, caption, card } from "../shared";
import { saveTonight } from "./actions";

type Condition = keyof typeof CONDITIONS;

type Loaded = {
  booked: number | null;
  walkInsApp: number | null;
  walkInsChef: number | null;
  tempApp: number | null;
  tempChef: number | null;
  conditionApp: Condition | null;
  conditionChef: Condition | null;
};

const section = cn(card, "gap-2.5 px-4 py-3.5");
const appLine = cn(caption, "text-right whitespace-pre-line");

// A temperature to step from when neither the chef nor the app has one.
const START_TEMP = 60;

// The Navigation API's navigation object, which TypeScript's DOM types don't
// include yet; its history entries they do. Its entries are this origin's, so
// the one before the current entry is the page Adjust was opened from, when
// there is one.
type Navigation = {
  currentEntry: NavigationHistoryEntry | null;
  entries(): NavigationHistoryEntry[];
};

export function AdjustForm({ date, loaded }: { date: string; loaded: Loaded }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  // Set once a save succeeds, so Save stays off while Today loads.
  const [done, setDone] = useState(false);
  const [booked, setBooked] = useState(loaded.booked);
  // The chef's walk-ins; null follows the app's.
  const [walkIns, setWalkIns] = useState(loaded.walkInsChef);
  const [temp, setTemp] = useState(loaded.tempChef ?? loaded.tempApp);
  const [condition, setCondition] = useState(
    loaded.conditionChef ?? loaded.conditionApp,
  );

  const { walkInsApp, tempApp, conditionApp } = loaded;
  const current = forecastCovers({
    booked,
    walkInsApp,
    walkInsChef: walkIns,
    conditionApp,
    conditionChef: condition,
    covers: null,
  });
  const app = forecastCovers({
    booked,
    walkInsApp,
    walkInsChef: null,
    conditionApp,
    conditionChef: null,
    covers: null,
  });
  const shownWalkIns = current.walkIns?.value ?? null;

  // Next can keep this form's state when the chef leaves Adjust, so an error
  // from a failed save, and a finished save's disabled Save, are cleared on
  // leaving; unsaved edits usually stay.
  useLayoutEffect(
    () => () => {
      setError(null);
      setDone(false);
    },
    [],
  );

  // After a save, step back to the Today that opened Adjust, so history
  // doesn't hold Today twice. Otherwise Adjust is replaced with Today: when
  // it wasn't opened from Today, when that Today is from an earlier page load
  // (the browser may show it as it was before the save), or where the browser
  // has no Navigation API.
  function backToToday() {
    const navigation = (window as { navigation?: Navigation }).navigation;
    const index = navigation?.currentEntry?.index ?? 0;
    const previous = navigation?.entries()[index - 1];
    if (
      previous?.sameDocument &&
      previous.url &&
      new URL(previous.url).pathname === "/"
    ) {
      router.back();
    } else {
      router.replace("/");
    }
  }

  const appWeather = [
    tempApp !== null && `${tempApp}°`,
    conditionApp !== null && conditionApp,
  ].filter(Boolean);

  return (
    // Submitted from onSubmit, not a function `action`: React resets a form
    // after a function action, which would put the condition radios back to
    // their first selection when a save returns an error.
    <form
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        startTransition(async () => {
          let result: { error: string } | null;
          try {
            result = await saveTonight({
              date,
              booked,
              walkInsChef: walkIns,
              temp,
              condition,
              tempApp,
              conditionApp,
            });
          } catch {
            // The request itself failed, such as on a dropped connection or
            // after a deploy replaced the action; the edits stay on screen.
            result = { error: "Couldn't save. Try again." };
          }
          // The chef may have left Adjust while it saved; the save still
          // counts, but neither the error nor the step back applies.
          if (window.location.pathname !== "/adjust") return;
          if (result) {
            setError(result.error);
          } else {
            setDone(true);
            backToToday();
          }
        });
      }}
      className="flex flex-1 flex-col gap-3"
    >
      <div
        role="status"
        className="flex flex-col gap-0.5 rounded-xl bg-primary-tint px-4 py-3"
      >
        <p className="text-xl font-bold text-primary-text-strong tabular-nums">
          {current.covers
            ? `${current.covers.reason} = ${current.covers.value} covers`
            : booked === null
              ? "Enter bookings to see covers"
              : "Enter walk-ins to see covers"}
        </p>
        {app.covers && (
          <p className={caption}>
            App: {app.covers.reason} = {app.covers.value}
          </p>
        )}
      </div>

      <section aria-label="Reservations booked" className={section}>
        <Top
          title="Reservations booked"
          edited={booked !== loaded.booked}
          auto={loaded.booked === null ? "To enter" : "Entered"}
        />
        <div className="flex items-center justify-between gap-1.5">
          <Jump
            label="Minus 10 reservations"
            disabled={!booked}
            onClick={() => setBooked(Math.max(0, (booked ?? 0) - 10))}
          >
            −10
          </Jump>
          <Stepper
            value={booked}
            fewer="Minus 1 reservation"
            more="Plus 1 reservation"
            onFewer={booked ? () => setBooked(booked - 1) : undefined}
            onMore={() => setBooked((booked ?? 0) + 1)}
          />
          <Jump
            label="Plus 10 reservations"
            onClick={() => setBooked((booked ?? 0) + 10)}
          >
            +10
          </Jump>
        </div>
        {current.reserved && booked !== null && (
          <p className={caption}>
            App: ~{booked - current.reserved.value} no-shows →{" "}
            {current.reserved.value} seated
          </p>
        )}
      </section>

      <section aria-label="Walk-ins" className={section}>
        <Top title="Walk-ins" edited={walkIns !== null} auto="Auto" />
        <div className="flex items-center justify-between gap-3">
          <Stepper
            value={shownWalkIns}
            fewer="Fewer walk-ins"
            more="More walk-ins"
            onFewer={
              shownWalkIns ? () => setWalkIns(shownWalkIns - 1) : undefined
            }
            onMore={() => setWalkIns((shownWalkIns ?? 0) + 1)}
          />
          <div className="flex flex-col items-end">
            <p className={appLine}>
              {current.appWalkIns
                ? `App: ${current.appWalkIns.value}\n${current.appWalkIns.reason}`
                : "App: no history yet"}
            </p>
            {walkIns !== null && (
              <button
                type="button"
                onClick={() => setWalkIns(null)}
                className="min-h-11 text-[15px] font-semibold text-primary-text hover:text-primary-text-strong"
              >
                Reset to app
              </button>
            )}
          </div>
        </div>
      </section>

      <section aria-label="Weather" className={section}>
        <Top
          title="Weather · dinner"
          edited={temp !== tempApp || condition !== conditionApp}
          auto="Auto"
        />
        <fieldset className="grid grid-cols-4 gap-1.5">
          <legend className="sr-only">Conditions</legend>
          {(Object.keys(CONDITIONS) as Condition[]).map((c) => (
            <label
              key={c}
              className="flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-[1.5px] bg-card text-[15px] font-semibold has-checked:border-2 has-checked:border-primary has-checked:bg-primary-tint has-checked:text-primary-text-strong has-focus-visible:ring-3 has-focus-visible:ring-ring/50"
            >
              <input
                type="radio"
                name="condition"
                value={c}
                checked={condition === c}
                onChange={() => setCondition(c)}
                className="sr-only"
              />
              {CONDITIONS[c]}
            </label>
          ))}
        </fieldset>
        <div className="flex items-center justify-between gap-3">
          <Stepper
            value={temp}
            unit="°"
            fewer="Colder"
            more="Warmer"
            onFewer={() => setTemp((temp ?? START_TEMP) - 1)}
            onMore={() => setTemp((temp ?? START_TEMP) + 1)}
          />
          <p className={appLine}>
            {appWeather.length > 0
              ? `App: ${appWeather.join(" ")}`
              : "App: couldn't load"}
          </p>
        </div>
      </section>

      {error && (
        <p role="alert" className={cn(caption, "text-primary-text-strong")}>
          {error}
        </p>
      )}
      <Button
        type="submit"
        size="cta"
        disabled={pending || done}
        className="mt-auto"
      >
        Save
      </Button>
    </form>
  );
}

function Top({
  title,
  edited,
  auto,
}: {
  title: string;
  edited: boolean;
  auto: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-lg font-semibold">{title}</h2>
      <span
        className={cn(
          caption,
          "rounded-full px-3 py-1",
          edited
            ? "bg-primary-tint text-primary-text-strong"
            : "bg-muted text-muted-foreground",
        )}
      >
        {edited ? "Edited" : auto}
      </span>
    </div>
  );
}

// The value with − and + either side. A missing onFewer disables −, which is
// how counts stop at 0.
function Stepper({
  value,
  unit = "",
  fewer,
  more,
  onFewer,
  onMore,
}: {
  value: number | null;
  unit?: string;
  fewer: string;
  more: string;
  onFewer?: () => void;
  onMore: () => void;
}) {
  const round =
    "flex size-14 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={fewer}
        disabled={!onFewer}
        onClick={onFewer}
        className={cn(round, "bg-muted")}
      >
        <MinusIcon aria-hidden="true" className="size-6 stroke-[2.5]" />
      </button>
      <span
        aria-live="polite"
        className="min-w-16 text-center text-[26px] leading-[30px] font-bold tracking-tight tabular-nums"
      >
        {value === null ? "—" : `${value}${unit}`}
      </span>
      <button
        type="button"
        aria-label={more}
        onClick={onMore}
        className={cn(round, "bg-primary-tint")}
      >
        <PlusIcon
          aria-hidden="true"
          className="size-6 stroke-[2.5] text-primary"
        />
      </button>
    </div>
  );
}

function Jump({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-11 min-w-11 rounded-xl border-[1.5px] bg-card px-2 text-[15px] font-semibold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"
    >
      {children}
    </button>
  );
}
