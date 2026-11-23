"use client";

import {
  useEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { flushSync } from "react-dom";
import { CheckIcon, PencilIcon } from "lucide-react";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { BATCH_STEP, batchesToMake } from "@/lib/prep";
import { TIME_ZONE } from "@/lib/time-zone";
import type { Tonight } from "@/lib/tonight";
import {
  DoneMark,
  Stepper,
  appLine,
  caption,
  card,
  errorText,
  formatDay,
  inContainer,
  overline,
  quarters,
  resetButton,
  stickyFooter,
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

export function PrepList({
  date,
  lines,
  stale,
}: {
  date: string;
  lines: Line[];
  stale: boolean;
}) {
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
      {/* The phone screen; in print only the sheet shows. */}
      <div className="contents print:hidden">
        <div className="flex flex-wrap gap-1.5 pt-1.5">
          <span className={cn(chip, "bg-muted text-muted-foreground")}>
            {toPrep} to prep
          </span>
          <span className={cn(chip, "bg-sage-tint text-sage-text")}>
            {done} done
          </span>
          <span
            className={cn(chip, "bg-primary-tint text-primary-text-strong")}
          >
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

        <div className={stickyFooter}>
          <Button size="cta" onClick={() => window.print()}>
            Print prep sheet
          </Button>
        </div>
      </div>

      <PrintSheet date={date} stale={stale} toMake={toMake} covered={covered} />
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

// The columns of the printed sheet: done box, item, make, time, initials.
const sheetRow = "grid grid-cols-[40px_minmax(0,1fr)_150px_92px_64px] gap-3";
const sheetOverline = cn(overline, "text-[11px] leading-[14px]");
const sheetTag =
  "ml-1.5 inline-block rounded border border-primary-text px-1.5 align-[2px] text-[10px] leading-[14px] font-semibold tracking-[.04em] text-primary-text uppercase";
const initials = "h-[22px] border-b-[1.5px] border-foreground";

// The letter-size sheet shown only in print. It is for prep cooks, so it leaves
// out covers and weather. Marks are borders and strokes rather than fills,
// since browsers leave out backgrounds when printing by default.
function PrintSheet({
  date,
  stale,
  toMake,
  covered,
}: {
  date: string;
  stale: boolean;
  toMake: Line[];
  covered: Line[];
}) {
  // Stamped as printing starts, whether from Print prep sheet or the
  // browser's menu. flushSync renders it before the browser lays out the
  // page for print; a plain update would land after.
  const [printedAt, setPrintedAt] = useState<Date | null>(null);
  useEffect(() => {
    const stamp = () => flushSync(() => setPrintedAt(new Date()));
    window.addEventListener("beforeprint", stamp);
    return () => window.removeEventListener("beforeprint", stamp);
  }, []);

  return (
    <div className="hidden flex-col gap-5 text-foreground print:flex">
      <header className="border-b-2 border-foreground pb-4">
        <p className={sheetOverline}>Prep sheet · Dinner</p>
        <h1 className="mt-1 font-heading text-[32px] leading-[38px] font-semibold tracking-[-0.01em]">
          {formatDay(date, { weekday: "long", month: "long", day: "numeric" })}
        </h1>
        {stale && (
          <p className="mt-2 text-[13px] leading-[18px] font-semibold text-primary-text-strong">
            Out of date: update this list on Count, then print again.
          </p>
        )}
      </header>

      <section aria-label="Prep list">
        <div
          className={cn(sheetRow, "border-b-[1.5px] border-foreground pb-2")}
        >
          <p className={sheetOverline}>Done</p>
          {/* Lines come sorted by prepMinutes from Lines in
              app/(tabs)/prep/page.tsx. */}
          <p className={sheetOverline}>Item · longest first</p>
          <p className={sheetOverline}>Make</p>
          <p className={sheetOverline}>Time</p>
          <p className={sheetOverline}>Initials</p>
        </div>
        {toMake.map((l) => {
          const batches = batchesToMake(l);
          return (
            <div
              key={l.id}
              className={cn(sheetRow, "break-inside-avoid border-b py-[9px]")}
            >
              <SheetBox done={l.done} />
              <div className="wrap-break-word">
                <p className="text-[17px] leading-[22px] font-semibold">
                  {l.name}
                  {l.special && <span className={sheetTag}>Special</span>}
                  {edited(l) && <span className={sheetTag}>Chef</span>}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
                  {onHand(l)}
                </p>
                {l.note && (
                  <p className="mt-1.5 text-[13px] leading-[18px] font-semibold text-primary-text-strong">
                    Note: {l.note}
                  </p>
                )}
              </div>
              <div>
                <p className="text-[17px] leading-[22px] font-bold tabular-nums">
                  {batchWord(batches)}
                </p>
                <p className="mt-0.5 text-[13px] leading-4 text-muted-foreground tabular-nums">
                  {inContainer(batches * l.containersPerBatch, l.container)}
                </p>
              </div>
              <p className="text-sm leading-[22px] tabular-nums">
                {duration(l.prepMinutes)}
              </p>
              <div className={cn(initials, "mt-0.5")} />
            </div>
          );
        })}
        {[0, 1].map((i) => (
          <div key={i} className={cn(sheetRow, "h-10 items-end border-b pb-2")}>
            <SheetBox done={false} />
            <span />
            <span />
            <span />
            <div className={initials} />
          </div>
        ))}
      </section>

      {covered.length > 0 && (
        <section aria-label="Covered" className="flex flex-col gap-1">
          <p className={sheetOverline}>Covered · no prep needed</p>
          <p className="text-[13px] leading-[18px] text-muted-foreground tabular-nums">
            {covered.map((l) => `${l.name} (${counted(l)})`).join(" · ")}
          </p>
        </section>
      )}

      <footer className="flex justify-between gap-6 border-t pt-3 text-[11px] leading-[14px] text-muted-foreground tabular-nums">
        <span>
          {toMake.length} {toMake.length === 1 ? "item" : "items"}
          {printedAt && ` · Printed ${clockTime(printedAt)}`}
        </span>
        <span>Blank rows are for items added during the day</span>
      </footer>
    </div>
  );
}

// A box to tick by hand, ticked already when the line is done.
function SheetBox({ done }: { done: boolean }) {
  return (
    <span className="mt-0.5 flex size-[22px] items-center justify-center rounded border-2 border-foreground">
      {done && <CheckIcon aria-hidden="true" className="size-4 stroke-3" />}
    </span>
  );
}

// The chef's batches differ from the app's.
function edited(l: Line) {
  return l.batchesChef !== null && l.batchesChef !== l.batchesApp;
}

function onHand(l: Line) {
  return `On hand: ${counted(l)}`;
}

function counted(l: Line) {
  return l.amount === null ? "not counted" : inContainer(l.amount, l.container);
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

// "9:40am", in the restaurant's time zone. The space before AM may be a
// narrow no-break one, so any whitespace is removed.
function clockTime(date: Date) {
  return date
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: TIME_ZONE,
    })
    .replace(/\s/g, "")
    .toLowerCase();
}
