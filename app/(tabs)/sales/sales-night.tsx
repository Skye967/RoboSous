"use client";

import {
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { Button, buttonVariants } from "@/components/ui/button";
import { type AccuracyRanges, nightAccuracy } from "@/lib/accuracy";
import {
  CONDITIONS,
  Jump,
  Stepper,
  WeatherCredit,
  caption,
  card,
  chip,
  editedChip,
  errorText,
  overline,
  resetButton,
  smallCaption,
  withError,
} from "../shared";
import { AccuracyCard } from "./accuracy";
import { importSales, saveSale } from "./actions";

// Mirror lib/sales.ts's MAX_CSV_BYTES and the 9999 cap of its count, not
// imported, which would bring Papaparse into the page. The file size is
// checked here so a file too big for the request gets a plain message instead
// of Next's error.
const MAX_FILE_BYTES = 900_000;
const MAX = 9999;

// The file name and when it came in, and the Import CSV button. A pick is
// sent whole; when the import would replace the chef's edits it asks first
// and sends it again only on Replace. After an import it opens the latest
// night the file held, when that isn't the one shown. date is the night
// shown, null before any are recorded.
export function ImportCard({
  date,
  title,
  detail,
}: {
  date: string | null;
  title: string;
  detail: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState<{ file: File; edits: number } | null>(
    null,
  );
  const [message, setMessage] = useState<{
    text: string;
    error: boolean;
  } | null>(null);
  // Next keeps this card, and its state, across nights and while the chef is
  // on another tab. A result or an open warning belongs to the moment it came
  // up, so both are dropped on leaving Sales and when the chef moves to
  // another night, but not when this card's own import opened that night.
  const [shownFor, setShownFor] = useState(date);
  const [opened, setOpened] = useState<string | null>(null);
  if (date !== shownFor) {
    setShownFor(date);
    setOpened(null);
    if (date !== opened) {
      setMessage(null);
      setConfirm(null);
    }
  }
  useLayoutEffect(
    () => () => {
      setMessage(null);
      setConfirm(null);
    },
    [],
  );

  function send(file: File, replace: boolean) {
    setMessage(null);
    startTransition(async () => {
      let result: Awaited<ReturnType<typeof importSales>>;
      try {
        result = await importSales({ file, replace });
      } catch {
        result = { error: "Couldn't import. Try again." };
      }
      if ("error" in result) {
        setConfirm(null);
        setMessage({ text: result.error, error: true });
      } else if ("confirm" in result) {
        setConfirm({ file, edits: result.confirm });
      } else {
        setConfirm(null);
        const { nights, latest, unmatched } = result.imported;
        setMessage({
          text: [
            `Imported ${nights} ${nights === 1 ? "night" : "nights"}`,
            unmatched > 0 &&
              `${unmatched} POS ${unmatched === 1 ? "name" : "names"} not matched to a dish`,
          ]
            .filter(Boolean)
            .join(" · "),
          error: false,
        });
        if (latest !== date) {
          setOpened(latest);
          router.push(`/sales?night=${latest}`);
        }
      }
    });
  }

  return (
    <>
      <section
        aria-label="Import"
        className={cn(
          card,
          "flex-row items-center justify-between gap-3 px-4 py-3",
        )}
      >
        <div className="min-w-0">
          <p className="truncate font-semibold">{title}</p>
          <p className={smallCaption}>{detail}</p>
        </div>
        {/* The input is sr-only rather than hidden, so it stays reachable by
            keyboard; the label shows its focus. */}
        <label
          className={cn(
            buttonVariants({ variant: "outline" }),
            "h-12 cursor-pointer rounded-xl border-[1.5px] bg-card px-4 text-base font-semibold has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
            pending && "pointer-events-none opacity-50",
          )}
        >
          Import CSV
          <input
            type="file"
            accept=".csv,text/csv"
            disabled={pending}
            className="sr-only"
            onChange={(event) => {
              const input = event.currentTarget;
              const file = input.files?.[0];
              // Cleared so picking the same file again still fires change.
              input.value = "";
              if (!file) return;
              setConfirm(null);
              if (file.size > MAX_FILE_BYTES) {
                setMessage({
                  text: "That file is too big to import.",
                  error: true,
                });
                return;
              }
              send(file, false);
            }}
          />
        </label>
      </section>

      {confirm && (
        <section
          role="alert"
          className="flex flex-col gap-2.5 rounded-2xl border-[1.5px] border-primary bg-primary-tint px-4 py-3.5"
        >
          <div>
            <p className="font-semibold text-primary-text-strong">
              Replace your edits?
            </p>
            <p className={cn(caption, "text-foreground")}>
              {confirm.edits} of your numbers on the nights in this file would
              be replaced by the POS&apos;s.
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="cta"
              className="flex-1"
              disabled={pending}
              onClick={() => send(confirm.file, true)}
            >
              Replace
            </Button>
            <Button
              variant="outline"
              size="cta"
              className="flex-1 border-[1.5px] bg-card"
              disabled={pending}
              onClick={() => setConfirm(null)}
            >
              Keep edits
            </Button>
          </div>
        </section>
      )}

      <p
        role={message?.error ? "alert" : "status"}
        className={cn(
          message?.error ? errorText : caption,
          !message && "sr-only",
        )}
      >
        {pending ? "Importing…" : message?.text}
      </p>
    </>
  );
}

type Line = {
  id: number;
  posName: string;
  // The matched dish's name; null when the POS name matched no dish.
  name: string | null;
  qty: number;
  // What the POS reported; null when the report can't be read.
  posQty: number | null;
};

type Field = "covers" | "reservations" | number;

// A recorded night's numbers, each saved on every tap as Count's are: shown
// at once, put back with an error on its row if the save fails. Walk-ins are
// covers − reservations, so stepping them changes covers. pos holds the
// report's numbers, null when it can't be read; an edit is a number that
// differs from it, and Reset to POS sends the POS's number back.
export function NightForm({
  date,
  night,
  pos,
  lines,
  accuracy,
}: {
  date: string;
  night: {
    covers: number;
    reservations: number | null;
    temp: number | null;
    condition: keyof typeof CONDITIONS | null;
    forecastCovers: number | null;
  };
  pos: { covers: number; reservations: number | null } | null;
  lines: Line[];
  accuracy: AccuracyRanges | null;
}) {
  const [, startTransition] = useTransition();
  const [errors, setErrors] = useState(new Map<Field, string>());
  // Each field's latest tap, so an earlier save that returns late can't set
  // or clear its message.
  const taps = useRef(new Map<Field, number>());
  const [open, setOpen] = useState<number | null>(null);
  const saved = new Map<Field, number | null>([
    ["covers", night.covers],
    ["reservations", night.reservations],
    ...lines.map((l) => [l.id, l.qty] as const),
  ]);
  const [values, setValue] = useOptimistic(
    saved,
    (shown, [field, value]: [Field, number | null]) =>
      new Map(shown).set(field, value),
  );
  const current = (field: Field) =>
    errors.has(field) ? saved.get(field)! : values.get(field)!;

  // value is null only for reservations, which the chef can clear.
  function save(field: Field, value: number | null, label: string) {
    const tap = (taps.current.get(field) ?? 0) + 1;
    taps.current.set(field, tap);
    setErrors((shown) => withError(shown, field, null));
    startTransition(async () => {
      setValue([field, value]);
      let result: { error: string } | null;
      try {
        result = await saveSale(
          field === "reservations"
            ? { field, date, value }
            : typeof field === "number"
              ? { field: "qty", date, saleId: field, value: value! }
              : { field, date, value: value! },
        );
      } catch {
        result = { error: "Couldn't save. Try again." };
      }
      if (taps.current.get(field) !== tap) return;
      setErrors((shown) =>
        withError(shown, field, result && `${label}: ${result.error}`),
      );
    });
  }

  const covers = current("covers")!;
  const reservations = current("reservations");
  const walkIns = reservations === null ? null : covers - reservations;
  const walkInsEdited = pos !== null && covers !== pos.covers;
  const reservationsEdited =
    pos?.reservations != null && reservations !== pos.reservations;
  const weather = [
    night.temp !== null && `${night.temp}°`,
    night.condition && CONDITIONS[night.condition],
  ].filter(Boolean);

  return (
    <>
      <section aria-label="Covers" className={cn(card, "gap-2 px-5 py-4")}>
        <div className="flex items-center justify-between">
          <h2 className={overline}>Covers</h2>
          <span className="text-[22px] leading-[26px] font-bold tabular-nums">
            {covers}
          </span>
        </div>

        <Row
          title="Reservations"
          edited={reservationsEdited}
          note={
            pos?.reservations == null
              ? "Not in POS report · enter from bookings"
              : reservationsEdited
                ? `POS: ${pos.reservations}`
                : "From POS report"
          }
          // Offered only where the POS's number fits within covers as they
          // stand; otherwise the chef changes walk-ins first.
          onReset={
            reservationsEdited && pos!.reservations! <= covers
              ? () => save("reservations", pos!.reservations!, "Reservations")
              : undefined
          }
          // Where the POS has none, the chef's entry can be taken back to
          // none, which is not the same as 0 to the walk-in average.
          onClear={
            pos !== null && pos.reservations === null && reservations !== null
              ? () => save("reservations", null, "Reservations")
              : undefined
          }
          error={errors.get("reservations")}
          // Reservations run near a hundred, too many to enter one by one.
          footer={
            <div className="flex justify-end gap-1.5">
              <Jump
                label="Minus 10 reservations"
                disabled={!reservations}
                onClick={() =>
                  save(
                    "reservations",
                    Math.max(0, reservations! - 10),
                    "Reservations",
                  )
                }
              >
                −10
              </Jump>
              <Jump
                label="Plus 10 reservations"
                disabled={(reservations ?? 0) >= covers}
                onClick={() =>
                  save(
                    "reservations",
                    Math.min(covers, (reservations ?? 0) + 10),
                    "Reservations",
                  )
                }
              >
                +10
              </Jump>
            </div>
          }
        >
          <Stepper
            value={reservations}
            fewer="Fewer reservations"
            more="More reservations"
            onFewer={
              reservations
                ? () => save("reservations", reservations - 1, "Reservations")
                : undefined
            }
            onMore={
              (reservations ?? 0) < covers
                ? () =>
                    save(
                      "reservations",
                      (reservations ?? 0) + 1,
                      "Reservations",
                    )
                : undefined
            }
          />
        </Row>

        <Row
          title="Walk-ins"
          edited={walkInsEdited}
          note={
            walkIns === null
              ? "Enter reservations first"
              : walkInsEdited
                ? `POS: ${pos!.covers - (pos!.reservations ?? reservations!)} (covers − reservations)`
                : "POS covers − reservations"
          }
          // As for reservations: offered only where the POS's covers still
          // hold the reservations.
          onReset={
            walkInsEdited && (reservations ?? 0) <= pos!.covers
              ? () => save("covers", pos!.covers, "Walk-ins")
              : undefined
          }
          error={errors.get("covers")}
        >
          <Stepper
            value={walkIns}
            fewer="Fewer walk-ins"
            more="More walk-ins"
            onFewer={
              walkIns ? () => save("covers", covers - 1, "Walk-ins") : undefined
            }
            onMore={
              walkIns !== null && covers < MAX
                ? () => save("covers", covers + 1, "Walk-ins")
                : undefined
            }
          />
        </Row>

        <div className="flex flex-col gap-0.5 border-t pt-2">
          <p className={smallCaption}>
            {[
              pos && `POS: ${pos.covers} covers`,
              night.forecastCovers !== null &&
                `App forecast: ${night.forecastCovers}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className={smallCaption}>
            Actual:{" "}
            {weather.length > 0 ? weather.join(" · ") : "weather not known"}
          </p>
          <WeatherCredit />
        </div>
      </section>

      <AccuracyCard
        ranges={accuracy}
        night={nightAccuracy(night.forecastCovers, night.covers)}
        date={date}
      />

      <section
        aria-label="Dishes sold"
        className={cn(card, "gap-0 px-5 pt-4 pb-1")}
      >
        <div className="flex justify-between pb-1">
          <h2 className={overline}>Dish · tap to edit</h2>
          <p className={overline}>Sold</p>
        </div>
        {lines.map((l) => {
          const qty = current(l.id)!;
          const edited = l.posQty !== null && qty !== l.posQty;
          const name = l.name ?? l.posName;
          const isOpen = open === l.id;
          const error = errors.get(l.id);
          return (
            <div
              key={l.id}
              className="flex flex-col border-b py-1.5 last:border-0"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : l.id)}
                className="flex min-h-13 items-center justify-between gap-2 rounded-md text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className="flex min-w-0 flex-col items-start gap-0.5">
                  <span className="text-[17px] font-semibold">{name}</span>
                  {l.name === null && (
                    <span
                      className={cn(chip, "bg-special-tint text-special-text")}
                    >
                      Not matched to a dish
                    </span>
                  )}
                  {edited && <span className={editedChip}>Edited</span>}
                </span>
                <span className="flex flex-col items-end">
                  <span
                    className={cn(
                      "text-[22px] leading-[26px] font-bold tabular-nums",
                      edited && "text-primary-text-strong",
                    )}
                  >
                    {qty}
                  </span>
                  {edited && (
                    <span className={smallCaption}>POS: {l.posQty}</span>
                  )}
                </span>
              </button>
              {isOpen && (
                <div className="flex items-center justify-between gap-2 pt-1 pb-2">
                  <Stepper
                    value={qty}
                    fewer={`One fewer ${name}`}
                    more={`One more ${name}`}
                    onFewer={qty ? () => save(l.id, qty - 1, name) : undefined}
                    onMore={
                      qty < MAX ? () => save(l.id, qty + 1, name) : undefined
                    }
                  />
                  {edited && (
                    <button
                      type="button"
                      onClick={() => save(l.id, l.posQty!, name)}
                      className={resetButton}
                    >
                      Reset to POS
                    </button>
                  )}
                </div>
              )}
              {error && (
                <p role="alert" className={cn(errorText, "pb-2")}>
                  {error}
                </p>
              )}
            </div>
          );
        })}
        <p className={cn(smallCaption, "py-3")}>
          Edits only change the numbers the forecast learns from. Your POS
          records stay as they are.
        </p>
      </section>
    </>
  );
}

// One editable number in the Covers card: its title, Edited chip, note and
// Reset to POS or Clear on the left, its stepper on the right, and any further
// controls (footer) below.
function Row({
  title,
  edited,
  note,
  onReset,
  onClear,
  error,
  footer,
  children,
}: {
  title: string;
  edited: boolean;
  note: string;
  onReset?: () => void;
  onClear?: () => void;
  error?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1 border-t pt-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 flex-col items-start gap-0.5">
          <h3 className="text-[17px] font-semibold">{title}</h3>
          {edited && <span className={editedChip}>Edited</span>}
          <p className={smallCaption}>{note}</p>
          {onReset && (
            <button type="button" onClick={onReset} className={resetButton}>
              Reset to POS
            </button>
          )}
          {onClear && (
            <button type="button" onClick={onClear} className={resetButton}>
              Clear
            </button>
          )}
        </div>
        {children}
      </div>
      {footer}
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
    </div>
  );
}
