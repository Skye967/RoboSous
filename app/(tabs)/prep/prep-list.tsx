"use client";

import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { PencilIcon } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import { BATCH_STEP, batchesToMake } from "@/lib/prep";
import type { Tonight } from "@/lib/tonight";
import {
  DoneMark,
  Stepper,
  appLine,
  caption,
  card,
  errorText,
  inContainer,
  overline,
  quarters,
  resetButton,
  withError,
} from "../shared";
import { savePrepItem } from "./actions";

type Saved = {
  batchesChef: number | null;
  note: string | null;
  done: boolean;
};

type Line = Tonight["recipes"][number] &
  Saved & { batchesApp: number; special: boolean };

const chip = cn(caption, "rounded-full px-3 py-1");

export function PrepList({ date, lines }: { date: string; lines: Line[] }) {
  const [, startTransition] = useTransition();
  // A failed save's message, by recipe id. It stays until that line is
  // tapped again, even when a later save of another field succeeds, since
  // that save doesn't carry the failed field.
  const [errors, setErrors] = useState(new Map<number, string>());
  // The lines from the last render, with each change merged in while it
  // saves; React replays the changes still saving onto each new render. As on
  // Count, a line whose save failed is read from the last render.
  const [shown, setShown] = useOptimistic(
    new Map(lines.map((l) => [l.id, l])),
    (shown, [id, change]: [number, Partial<Saved>]) =>
      new Map(shown).set(id, { ...shown.get(id)!, ...change }),
  );
  const current = (l: Line): Line => (errors.has(l.id) ? l : shown.get(l.id)!);

  // Sends only the fields this tap changed. Next sends this page's actions
  // one at a time, so the last tap on a field wins.
  function save(line: Line, change: Partial<Saved>) {
    const id = line.id;
    setErrors((errors) => withError(errors, id, null));
    startTransition(async () => {
      setShown([id, change]);
      let result: { error: string } | null;
      try {
        result = await savePrepItem({ date, recipeId: id, ...change });
      } catch {
        // The request itself failed, such as on a dropped connection.
        result = { error: "Couldn't save. Try again." };
      }
      if (result) {
        setErrors((errors) =>
          withError(errors, id, `${line.name}: ${result.error}`),
        );
      }
    });
  }

  const now = lines.map(current);
  // The app found enough on hand, the chef hasn't asked for any and there is
  // no note, since Covered shows neither. A chef value of 0 or a note keeps
  // the line in the list, where it can be edited back; clearing both on an
  // app-0 line, by Reset to app or emptying the note, moves it to Covered
  // and focus falls to the page.
  const isCovered = (l: Line) =>
    l.batchesApp === 0 && l.batchesChef === null && !l.note;
  const covered = now.filter(isCovered);
  const toMake = now.filter((l) => !isCovered(l));
  const done = toMake.filter((l) => l.done).length;
  const toPrep = toMake.filter((l) => !l.done && batchesToMake(l) > 0).length;
  const changed = now.filter((l) => edited(l) || l.note).length;

  return (
    <>
      <div className="flex flex-wrap gap-1.5 pt-1.5">
        <span className={cn(chip, "bg-muted text-muted-foreground")}>
          {toPrep} to prep
        </span>
        <span className={cn(chip, "bg-sage-tint text-sage-text")}>
          {done} done
        </span>
        <span className={cn(chip, "bg-primary-tint text-primary-text-strong")}>
          {changed} changed by chef
        </span>
      </div>

      {toMake.map((l) => (
        <PrepLine
          key={l.id}
          line={l}
          error={errors.get(l.id)}
          save={(change) => save(l, change)}
        />
      ))}

      <details className="group rounded-2xl border border-dashed px-4 py-1">
        <summary className="flex min-h-13 cursor-pointer list-none items-center justify-between rounded-md text-[15px] font-semibold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
          Covered, no prep needed ({covered.length})
          <span
            aria-hidden="true"
            className="transition-transform group-open:rotate-180"
          >
            ▾
          </span>
        </summary>
        <ul className="flex flex-col gap-2.5 pb-3">
          {covered.map((l) => (
            <li key={l.id}>
              <p className="font-semibold">{l.name}</p>
              <p className={caption}>{onHand(l)}</p>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

function PrepLine({
  line,
  error,
  save,
}: {
  line: Line;
  error: string | undefined;
  save: (change: Partial<Saved>) => void;
}) {
  const [editing, setEditing] = useState(false);
  // Seeded from the line each time Edit opens the panel.
  const [note, setNote] = useState("");
  const panel = useRef<HTMLFormElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  // Set when the panel closes, so focus goes back to the Edit button that
  // replaces it, rather than to the page.
  const refocus = useRef(false);

  // The panel takes the Edit button's place, so focus moves with it: to the
  // panel when it opens (not its note, which would raise the phone
  // keyboard), and back to Edit when it closes.
  useEffect(() => {
    if (editing) panel.current?.focus();
    else if (refocus.current) edit.current?.focus();
    refocus.current = false;
  }, [editing]);

  const batches = batchesToMake(line);
  const isEdited = edited(line);
  // Stepping onto the app's number clears the override, so a later rebuild
  // that changes the app's number isn't held back by an equal chef value;
  // except at 0, where clearing it would move the line to Covered mid-edit.
  const setBatches = (n: number) =>
    save({ batchesChef: n === line.batchesApp && n > 0 ? null : n });
  const appText = `App: ${batchWord(line.batchesApp)} · ${inContainer(line.batchesApp * line.containersPerBatch, line.container)}`;

  return (
    <section
      aria-label={line.name}
      className={cn(card, "gap-1 p-0 pt-3 pr-4 pb-2 pl-1")}
    >
      <div className="flex items-start">
        <button
          type="button"
          role="checkbox"
          aria-checked={line.done}
          aria-label={`${line.name} done`}
          onClick={() => save({ done: !line.done })}
          className="flex size-14 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <DoneMark done={line.done} />
        </button>
        <div
          className={cn(
            "flex min-w-0 flex-1 flex-col gap-0.5 pt-1.5",
            line.done && "opacity-60",
          )}
        >
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">{line.name}</h2>
            {line.special && (
              <span className="rounded-full bg-special-tint px-2.5 py-0.5 text-[13px] leading-[18px] font-semibold text-special-text">
                Special
              </span>
            )}
          </div>
          <p className={caption}>{onHand(line)}</p>
          <p className="text-[13px] leading-[18px] font-medium text-muted-foreground tabular-nums">
            {duration(line.prepMinutes)}
          </p>
          {line.note && (
            <p className="mt-1 self-start rounded-lg bg-special-tint px-2 py-1 text-[15px] leading-5 font-semibold">
              Note: {line.note}
            </p>
          )}
        </div>
        <div className="flex shrink-0 flex-col items-end pt-1 pl-2 text-right">
          <span
            className={cn(
              "text-[26px] leading-[30px] font-bold tabular-nums",
              line.done
                ? "text-muted-foreground"
                : isEdited
                  ? "text-primary-text-strong"
                  : "text-primary-text",
            )}
          >
            <span className="sr-only">Make </span>
            {quarters(batches)}
          </span>
          <span className={caption}>{batchUnit(batches)}</span>
          <span className={cn(caption, "font-semibold text-foreground")}>
            {inContainer(batches * line.containersPerBatch, line.container)}
          </span>
          {isEdited && (
            <span className="text-[13px] leading-[18px] font-medium text-muted-foreground tabular-nums">
              App: {quarters(line.batchesApp)}
            </span>
          )}
        </div>
      </div>

      {editing ? (
        <form
          ref={panel}
          tabIndex={-1}
          aria-label={`Edit ${line.name}`}
          onSubmit={(event) => {
            event.preventDefault();
            const trimmed = note.trim();
            if (trimmed !== (line.note ?? "")) save({ note: trimmed || null });
            refocus.current = true;
            setEditing(false);
          }}
          className="mt-1 mb-1.5 ml-3 flex flex-col gap-3 border-t pt-3 outline-none"
        >
          <div className="flex flex-col gap-1.5">
            <p className={overline}>Amount</p>
            <div className="flex items-center justify-between gap-2">
              <Stepper
                value={quarters(batches)}
                spoken={`Make ${batchWord(batches)}`}
                fewer="Smaller batch"
                more="Bigger batch"
                onFewer={
                  batches > 0
                    ? () => setBatches(fewerBatches(batches))
                    : undefined
                }
                onMore={() => setBatches(moreBatches(batches))}
              />
              <div className="flex flex-col items-end">
                <p className={appLine}>{appText}</p>
                {/* Any chef value, so a leftover one equal to the app's can be
                    cleared too. */}
                {line.batchesChef !== null && (
                  <button
                    type="button"
                    // Takes the typed note with it, so it isn't lost if the
                    // line moves to Covered.
                    onClick={() =>
                      save({ batchesChef: null, note: note.trim() || null })
                    }
                    className={resetButton}
                  >
                    Reset to app
                  </button>
                )}
              </div>
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`note-${line.id}`} className={overline}>
              Note
            </label>
            <input
              id={`note-${line.id}`}
              type="text"
              maxLength={200}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="e.g. cut to 8 oz"
              className="min-h-12 w-full rounded-xl border-[1.5px] bg-card px-3.5 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </div>
          <button
            type="submit"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-12 self-end rounded-xl border-[1.5px] bg-card px-4 text-base font-semibold",
            )}
          >
            Done
          </button>
        </form>
      ) : (
        <button
          ref={edit}
          type="button"
          aria-label={`Edit ${line.name}`}
          onClick={() => {
            setNote(line.note ?? "");
            setEditing(true);
          }}
          className={cn(
            resetButton,
            "ml-11 inline-flex items-center gap-1.5 self-start px-3",
          )}
        >
          <PencilIcon aria-hidden="true" className="size-4.5" />
          Edit
        </button>
      )}

      {error && (
        <p role="alert" className={cn(errorText, "pb-1 pl-3")}>
          {error}
        </p>
      )}
    </section>
  );
}

// The chef's batches differ from the app's.
function edited(l: Line) {
  return l.batchesChef !== null && l.batchesChef !== l.batchesApp;
}

function onHand(l: Line) {
  return l.amount === null
    ? "On hand: not counted"
    : `On hand: ${inContainer(l.amount, l.container)}`;
}

// "½ batch", "1 batch", "0 batches", "2 batches".
// One or less reads singular, as inContainer's containers do; 0 is plural.
function batchUnit(n: number) {
  return n > 0 && n <= 1 ? "batch" : "batches";
}

function batchWord(n: number) {
  return `${quarters(n)} ${batchUnit(n)}`;
}

function fewerBatches(n: number) {
  return Math.max(0, n - BATCH_STEP);
}

function moreBatches(n: number) {
  return n + BATCH_STEP;
}

// "45 min", "4 hr", "1 hr 30 min".
function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest ? `${hours} hr ${rest} min` : `${hours} hr`;
}
