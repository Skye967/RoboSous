"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ClockIcon, InfoIcon, PlusIcon } from "lucide-react";
import { cn } from "cn";
import {
  Stepper,
  bandHead,
  caption,
  card,
  chip,
  editedChip,
  errorText,
  items,
  longDay,
  overline,
  pill,
  pillRow,
  resetButton,
  shownQuantity,
  smallCaption,
  stickyFooter,
  withError,
} from "@/app/(tabs)/shared";
import { buttonVariants } from "@/components/ui/button";
import { type GuideItem, PAR_LIMIT, unitWord } from "@/lib/order";
import type { orderLines } from "../count/count";
import { SAVE_FAILED } from "../count/review/sheet";
import { changeVendor, saveAmount } from "./actions";
import { AddItem } from "./add-item";

// An order line with the count it pairs with now (recalcOrderList).
export type Line = Awaited<ReturnType<typeof orderLines>>[number] & {
  count: number | null;
  countChanged: boolean;
};

// The order list: tonight's order lines under their vendors (vendorBands),
// each amount the app's (par − counted, rounded up) unless the chef changed
// it. Amounts, vendors and added items are for this day only. A vendor's
// lines at par are named under its rows rather than listed.
export function OrderList({
  date,
  bands,
  addable,
  vendors,
}: {
  date: string;
  bands: { vendorName: string; rows: Line[]; atPar: Line[] }[];
  // Guide items neither counted nor on the list: the not-counted note, and,
  // with the lines at par, Add item's choices.
  addable: GuideItem[];
  vendors: string[];
}) {
  const [, startTransition] = useTransition();
  const [moving, startMove] = useTransition();
  // A failed save's message, and each line's latest tap, by line id and
  // what was saved, so an earlier save that returns late can't set or clear
  // the message, and an amount and a vendor change on one line keep their
  // own.
  const [errors, setErrors] = useState(new Map<string, string>());
  const taps = useRef(new Map<string, number>());
  // The chef's amounts from the last render, with each change shown while it
  // saves; a line whose save failed is read from the last render instead, as
  // on Review. A vendor change waits for its save instead, as it moves the
  // line to another band.
  const lines = bands.flatMap((b) => b.rows);
  const [amounts, setAmount] = useOptimistic(
    new Map(lines.map((l) => [l.id, l.amountChef])),
    (shown, [id, amount]: [number, number | null]) =>
      new Map(shown).set(id, amount),
  );
  // The line whose vendors are open.
  const [choosing, setChoosing] = useState<number | null>(null);
  // The band whose Add item is open, kept while its sheet slides away.
  const [adding, setAdding] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);

  function report(key: string, tap: number, message: string | null) {
    if (taps.current.get(key) !== tap) return;
    setErrors((shown) => withError(shown, key, message));
  }

  function tapOf(key: string) {
    const tap = (taps.current.get(key) ?? 0) + 1;
    taps.current.set(key, tap);
    setErrors((shown) => withError(shown, key, null));
    return tap;
  }

  // Sends the whole amount rather than the change, so the last tap wins
  // whatever happened to earlier saves; Next sends actions one at a time.
  function save(line: Line, amount: number | null) {
    const key = `${line.id} amount`;
    const tap = tapOf(key);
    startTransition(async () => {
      setAmount([line.id, amount]);
      let result: { error: string } | null;
      try {
        result = await saveAmount({ date, lineId: line.id, amount });
      } catch {
        // The request itself failed, such as on a dropped connection.
        result = SAVE_FAILED;
      }
      report(key, tap, result && `${line.name}: ${result.error}`);
    });
  }

  function move(line: Line, vendor: string) {
    const key = `${line.id} vendor`;
    const tap = tapOf(key);
    startMove(async () => {
      let result: { error: string } | null;
      try {
        result = await changeVendor({ date, lineId: line.id, vendor });
      } catch {
        result = SAVE_FAILED;
      }
      if (!result) setChoosing(null);
      report(key, tap, result && `${line.name}: ${result.error}`);
    });
  }

  const notCounted = addable.length;
  // Lines at par can be ordered too: Add item offers them with the items
  // not on the list, and picking one sets its chef amount. A line whose
  // guide item was deleted isn't offered.
  const atParLines = new Map<number, number>();
  const choices = [...addable];
  for (const line of bands.flatMap((b) => b.atPar)) {
    if (line.guideItemId === null) continue;
    atParLines.set(line.guideItemId, line.id);
    choices.push({
      id: line.guideItemId,
      name: line.name,
      unit: line.unit,
      vendorName: line.vendorNameChef ?? line.vendorName,
      par: line.par,
    });
  }
  choices.sort(
    (a, b) =>
      a.vendorName.toLowerCase().localeCompare(b.vendorName.toLowerCase()) ||
      a.name.toLowerCase().localeCompare(b.name.toLowerCase()),
  );

  return (
    <div className="flex flex-1 flex-col gap-3">
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>
          Step 3 of 3 · {longDay(date)}
        </p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Order list
        </h1>
        <div className="flex items-center justify-between gap-2 pt-1">
          <p className={caption}>
            {items(lines.length)} ·{" "}
            {bands.length === 1 ? "1 vendor" : `${bands.length} vendors`}
          </p>
          <span
            className={cn(
              chip,
              "flex items-center gap-1.5 bg-muted text-sm font-semibold",
            )}
          >
            <ClockIcon aria-hidden="true" className="size-3.5 stroke-[2.5]" />
            Locks at 4am
          </span>
        </div>
      </header>
      <p className={cn(caption, "text-sm leading-[18px]")}>
        Order = par − counted, rounded up. Change anything; it only affects
        tonight&apos;s list.
      </p>

      <section
        aria-label="Order list by vendor"
        className={cn(card, "overflow-hidden p-0")}
      >
        {bands.map((band) => (
          <div key={band.vendorName} role="group" aria-label={band.vendorName}>
            <div className={bandHead}>
              <h2 className={cn(overline, "text-foreground")}>
                {band.vendorName}
              </h2>
              <p className={cn(caption, "text-sm")}>
                {items(band.rows.length)}
              </p>
            </div>
            <ul>
              {band.rows.map((line) => {
                const chef = errors.has(`${line.id} amount`)
                  ? line.amountChef
                  : (amounts.get(line.id) ?? null);
                const app = line.amountApp;
                const amount = chef ?? app;
                // A change saving now sets count_at_edit to the count, so
                // the note goes with it.
                const countChanged =
                  line.countChanged && chef === line.amountChef;
                const current = line.vendorNameChef ?? line.vendorName;
                const others = vendors.filter(
                  (v) => v.toLowerCase() !== current.toLowerCase(),
                );
                // Stepping onto the app's number clears the chef's, so a
                // later count change isn't held back by an equal one; except
                // at 0, where clearing it would move the line to at par
                // mid-edit, as Prep's setBatches.
                const step = (n: number) =>
                  save(line, n === app && n > 0 ? null : n);
                // Keyed by what failed, as both can read the same.
                const lineErrors = (["amount", "vendor"] as const).flatMap(
                  (kind) => {
                    const error = errors.get(`${line.id} ${kind}`);
                    return error ? [[kind, error] as const] : [];
                  },
                );
                return (
                  <li
                    key={line.id}
                    className="flex flex-col gap-1.5 border-t px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <div className="min-w-32 flex-1">
                        <p className="text-[17px] leading-[22px] font-semibold">
                          {line.name}
                        </p>
                        <Caption line={line} amount={amount} />
                      </div>
                      <div className="flex items-center gap-1">
                        <Stepper
                          value={amount}
                          spoken={`Order ${amount ?? "none"} ${unitWord(line.unit, amount ?? 0)}`}
                          fewer={`One less ${line.name}`}
                          more={`One more ${line.name}`}
                          onFewer={
                            amount !== null && amount > 0
                              ? () => step(amount - 1)
                              : undefined
                          }
                          onMore={
                            (amount ?? 0) + 1 < PAR_LIMIT
                              ? () => step((amount ?? 0) + 1)
                              : undefined
                          }
                        />
                        <span
                          aria-hidden="true"
                          className="min-w-10 text-[15px] font-medium text-muted-foreground"
                        >
                          {unitWord(line.unit, amount ?? 0)}
                        </span>
                      </div>
                    </div>
                    {/* gap-y-3 here, and the vendors' pt-1.5 with the row's
                        gap-1.5, keep tapTarget overlays from overlapping. */}
                    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-3">
                      {/* Any chef amount where the app has one, so a chef's 0
                          equal to the app's can be cleared too. */}
                      {chef !== null && app !== null && (
                        <>
                          {countChanged ? (
                            <span
                              className={cn(
                                editedChip,
                                "px-2 text-[13px] leading-[18px] font-semibold",
                              )}
                            >
                              Count changed · app now says {app}
                            </span>
                          ) : (
                            <span className={smallCaption}>App: {app}</span>
                          )}
                          <button
                            type="button"
                            className={resetButton}
                            onClick={() => save(line, null)}
                          >
                            Reset to app
                          </button>
                        </>
                      )}
                      {others.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={choosing === line.id}
                          className={resetButton}
                          onClick={() =>
                            setChoosing(choosing === line.id ? null : line.id)
                          }
                        >
                          Change vendor
                        </button>
                      )}
                    </div>
                    {choosing === line.id && (
                      <div
                        role="group"
                        aria-label="Vendor for tonight"
                        className={cn(pillRow, "pt-1.5")}
                      >
                        {others.map((v) => (
                          <button
                            key={v}
                            type="button"
                            disabled={moving}
                            className={cn(pill, "disabled:opacity-50")}
                            onClick={() => move(line, v)}
                          >
                            {v}
                          </button>
                        ))}
                      </div>
                    )}
                    {lineErrors.map(([kind, error]) => (
                      <p key={kind} role="alert" className={errorText}>
                        {error}
                      </p>
                    ))}
                  </li>
                );
              })}
            </ul>
            {band.atPar.length > 0 && (
              <p className={cn(caption, "border-t px-4 py-2.5 text-sm")}>
                At par, nothing to order:{" "}
                {band.atPar.map((l) => l.name).join(", ")}
              </p>
            )}
            <button
              type="button"
              className="flex min-h-14 w-full items-center gap-2 border-t px-4 text-left text-[15px] font-semibold text-primary-text outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              onClick={() => {
                setAdding(band.vendorName);
                setAddOpen(true);
              }}
            >
              <PlusIcon
                aria-hidden="true"
                className="size-[18px] text-primary"
                strokeWidth={2.5}
              />
              Add item
            </button>
          </div>
        ))}
      </section>

      {notCounted > 0 && (
        <div className="flex items-start gap-2.5 px-1 pt-1">
          <InfoIcon
            aria-hidden="true"
            className="mt-px size-[18px] shrink-0 text-muted-foreground"
          />
          <p className={cn(caption, "text-sm leading-[19px]")}>
            <b className="text-foreground">
              {items(notCounted)} not counted · not ordered.
            </b>{" "}
            They were blank on your sheet. Use Add item if you need one.
          </p>
        </div>
      )}

      <div className={stickyFooter}>
        <Link href="/order" className={buttonVariants({ size: "cta" })}>
          Done
        </Link>
      </div>

      <AddItem
        date={date}
        vendor={adding}
        items={choices}
        atParLines={atParLines}
        open={addOpen}
        onOpenChange={setAddOpen}
      />
    </div>
  );
}

// What a line's amount comes from: its par and count, or why the app has no
// amount; and the vendor the chef moved it from. The past day's OrderCaption
// (app/order/history/[date]/page.tsx) words a line the same way; change them
// together.
function Caption({ line, amount }: { line: Line; amount: number | null }) {
  const moved = line.vendorNameChef ? ` · moved from ${line.vendorName}` : "";
  if (line.count === null) {
    return (
      <p className={caption}>
        {line.addedByChef ? "Added for tonight only" : "Not counted"}
        {moved}
      </p>
    );
  }
  const counted = `counted ${shownQuantity(line.count)}`;
  if (line.par === null) {
    return (
      <p className={cn(caption, amount === null && "text-primary-text-strong")}>
        No par · {counted}
        {amount === null && " — enter amount"}
        {moved}
      </p>
    );
  }
  return (
    <p className={caption}>
      par {shownQuantity(line.par)} · {counted}
      {moved}
    </p>
  );
}
