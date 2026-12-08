"use client";

import {
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ImageIcon, LoaderCircleIcon, PlusIcon } from "lucide-react";
import { cn } from "cn";
import {
  card,
  caption,
  errorText,
  overline,
  pill,
  stickyFooter,
  withError,
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import { type GuideItem, unitWord } from "@/lib/order";
import { saveQuantity, submitCount } from "../actions";
import type { dayLines } from "../count";
import { ItemPicker, type PickerMode } from "./item-picker";
import { NewNameSheet } from "./new-name";
import { QuantityControl, shownQuantity } from "./quantity";
import { SAVE_FAILED } from "./sheet";
import { ViewSheet } from "./view-sheet";

export type Line = Awaited<ReturnType<typeof dayLines>>[number];

// Review inventory: tonight's count as read from the sheet, under its
// headings in the order they first appear, for the chef to check against
// the photos and fix before Submit builds the order list. A name not in the
// order guide opens a sheet to add it, pick the item it should be, or remove
// it; Submit waits until none is left. Once submitted, the counts can still
// change and Add item still adds, and the order list follows them; pages and
// new names can't, as they rename, merge or remove lines, which the order
// list doesn't follow.
export function Review({
  date,
  submitted,
  photos,
  unread,
  lines,
  guide,
}: {
  date: string;
  submitted: boolean;
  photos: string[];
  // How many of photos haven't been read into the lines.
  unread: number;
  lines: Line[];
  guide: GuideItem[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // The line whose editor is open.
  const [open, setOpen] = useState<number | null>(null);
  // A failed save's message, by line id.
  const [errors, setErrors] = useState(new Map<number, string>());
  // Each line's latest tap, so an earlier save that returns late can't set or
  // clear that line's message.
  const taps = useRef(new Map<number, number>());
  // Each line's latest save, true once it saved; Submit waits on them.
  const saves = useRef(new Map<number, Promise<boolean>>());
  // The counts from the last render, with each change shown while it saves;
  // as on Count's CountForm, a line whose save failed is read from the last
  // render instead.
  const [quantities, setQuantity] = useOptimistic(
    new Map(lines.map((l) => [l.id, l.quantity])),
    (shown, [id, quantity]: [number, number]) =>
      new Map(shown).set(id, quantity),
  );
  // Set when Submit or Open order list is tapped, and cleared if it or a
  // count saving ahead of it fails, as CountForm's toPrep.
  const [toList, setToList] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [viewing, setViewing] = useState(false);
  // The new name the sheet is for, and the picker's mode, kept while their
  // sheets slide away so they don't change as they close.
  const [newName, setNewName] = useState<Line | null>(null);
  const [newNameOpen, setNewNameOpen] = useState(false);
  const [picker, setPicker] = useState<PickerMode | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const onReview = useRef(false);

  // Next can keep this screen's state when the chef leaves it, so its sheets
  // are closed and a wait to open the order list dropped on leaving, as on
  // CountForm.
  useLayoutEffect(() => {
    onReview.current = true;
    return () => {
      onReview.current = false;
      setViewing(false);
      setNewNameOpen(false);
      setPickerOpen(false);
      setToList(false);
      setSubmitError(null);
    };
  }, []);

  // The order list opens once the saves ahead of it are done, and on a draft
  // Submit too, as Count opens Prep.
  useEffect(() => {
    if (!pending && toList) router.push("/order/list");
  }, [pending, toList, router]);

  // Sends the whole quantity rather than the change, so the last tap wins
  // whatever happened to earlier saves; Next sends actions one at a time.
  function count(line: Line, quantity: number) {
    const tap = (taps.current.get(line.id) ?? 0) + 1;
    taps.current.set(line.id, tap);
    setErrors((shown) => withError(shown, line.id, null));
    let saved!: (ok: boolean) => void;
    saves.current.set(line.id, new Promise((resolve) => (saved = resolve)));
    startTransition(async () => {
      setQuantity([line.id, quantity]);
      let result: { error: string } | null;
      try {
        result = await saveQuantity({ date, lineId: line.id, quantity });
      } catch {
        // The request itself failed, such as on a dropped connection.
        result = SAVE_FAILED;
      }
      saved(result === null);
      if (taps.current.get(line.id) !== tap) return;
      if (result) setToList(false);
      setErrors((shown) =>
        withError(shown, line.id, result && `${line.name}: ${result.error}`),
      );
    });
  }

  // Submit, or once submitted, Open order list.
  function toOrderList() {
    if (toList) return;
    setSubmitError(null);
    setToList(true);
    startTransition(async () => {
      // A count that didn't save would be left out of the order list, so this
      // waits for the saves ahead of it and stops if the latest of any line
      // failed.
      const saved = await Promise.all(
        lines
          .filter((l) => !locked(l))
          .map((l) => saves.current.get(l.id) ?? true),
      );
      if (saved.includes(false)) {
        setToList(false);
        if (onReview.current) {
          setSubmitError(
            submitted
              ? "A count didn't save. Tap it again, then open the order list."
              : "A count didn't save. Tap it again, then submit.",
          );
        }
        return;
      }
      if (submitted) return;
      let result: { error: string } | null;
      try {
        result = await submitCount({ date });
      } catch {
        result = { error: "Couldn't submit. Try again." };
      }
      if (result) {
        setToList(false);
        if (onReview.current) setSubmitError(result.error);
      }
    });
  }

  function openPicker(mode: PickerMode) {
    setPicker(mode);
    setPickerOpen(true);
  }

  const current = (line: Line) =>
    errors.has(line.id)
      ? line.quantity
      : (quantities.get(line.id) ?? line.quantity);
  const newCount = lines.filter((l) => l.guideItemId === null).length;
  const vendors = [...new Set(guide.map((item) => item.vendorName))];
  const counted = new Set(lines.flatMap((l) => l.guideItemId ?? []));

  // Nothing can change while Submit is building the order list. Once it's
  // built, a name not in the order guide (one whose item was deleted since)
  // can't be sorted out, as Pick item, Add to order guide and Remove are for
  // a draft.
  const busy = submitted ? "Opening order list…" : "Building order list…";
  const locked = (line: Line) => submitted && line.guideItemId === null;
  const inert = (line: Line) => toList || locked(line);

  // A band per heading, in the order each first appears, as the sheet has
  // it. A read line with no heading is under the last heading above it, as
  // on a page that starts without repeating it. Lines the chef added
  // (addLine, which gives them no heading) come last, under Added by you.
  const groups = new Map<string, { heading: string | null; lines: Line[] }>();
  let last: string | null = null;
  for (const line of lines.filter((l) => !l.addedByChef)) {
    last = line.section ?? last;
    const key = last ?? "";
    const group = groups.get(key) ?? { heading: last, lines: [] };
    group.lines.push(line);
    groups.set(key, group);
  }
  const added = lines.filter((l) => l.addedByChef);
  const bands = [...groups.values()];
  if (added.length > 0) bands.push({ heading: "Added by you", lines: added });

  return (
    <div className="flex flex-1 flex-col gap-3.5">
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>Step 2 of 3</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Review inventory
        </h1>
        <p className={cn(caption, "pt-1")}>
          {lines.length === 0
            ? "Nothing counted yet."
            : `${lines.length === 1 ? "1 item" : `${lines.length} items`} counted${!submitted && newCount > 0 ? ` · ${newCount} new` : ""} · blank lines skipped`}
        </p>
        <div className="flex gap-2 pt-2">
          {photos.length > 0 && (
            <button
              type="button"
              className={cn(pill, "gap-1.5 text-primary-text")}
              onClick={() => setViewing(true)}
            >
              <ImageIcon aria-hidden="true" className="size-[18px]" />
              View sheet
            </button>
          )}
          {!submitted && !toList && (
            <Link
              href="/order/count"
              // Replaced, so going back from Take inventory can't reach this
              // review past a page that didn't upload: Review inventory
              // there stays off until every page is saved.
              replace
              className={cn(pill, "gap-1.5 text-primary-text")}
            >
              <PlusIcon aria-hidden="true" className="size-[18px]" />
              Add page
            </Link>
          )}
        </div>
        {!submitted && unread > 0 && (
          <p className={cn(caption, "pt-1 text-primary-text-strong")}>
            {unread === 1
              ? "1 page isn't read yet, so its items aren't here. Read it on "
              : `${unread} pages aren't read yet, so their items aren't here. Read them on `}
            <Link
              href="/order/count"
              replace
              className="underline underline-offset-2"
            >
              Take inventory
            </Link>
            .
          </p>
        )}
      </header>

      <section
        aria-label="Inventory in sheet order"
        className={cn(card, "overflow-hidden p-0")}
      >
        {bands.map(({ heading, lines: group }, i) => (
          <div
            // A sheet heading can read Added by you too.
            key={i}
            // Lines before any heading are no group of their own.
            role={heading === null ? undefined : "group"}
            aria-label={heading ?? undefined}
          >
            {heading !== null && (
              <div className="flex items-center justify-between gap-3 bg-muted px-4 py-2.5">
                <h2 className={cn(overline, "text-foreground")}>{heading}</h2>
                <p className={cn(caption, "text-sm")}>
                  {group.length === 1 ? "1 item" : `${group.length} items`}
                </p>
              </div>
            )}
            <ul>
              {group.map((line) => {
                const quantity = current(line);
                const isNew = line.guideItemId === null;
                const readOnly = inert(line);
                const note = isNew
                  ? readOnly
                    ? "Not in your order guide"
                    : "Not in your order guide · tap to add"
                  : line.addedByChef
                    ? "Added by you"
                    : line.changedByChef
                      ? "Changed by you"
                      : null;
                const row = (
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[17px] leading-[22px] font-semibold">
                        {line.name}
                      </span>
                      {note && (
                        <span
                          className={cn(
                            caption,
                            "block",
                            isNew && !readOnly && "text-primary-text",
                          )}
                        >
                          {note}
                        </span>
                      )}
                    </span>
                    {isNew && !readOnly && (
                      <span className="rounded-full bg-primary-tint px-2.5 py-0.5 text-[13px] leading-[18px] font-semibold text-primary-text-strong">
                        New
                      </span>
                    )}
                    <span className="min-w-9 text-right text-[22px] leading-[26px] font-bold tabular-nums">
                      {shownQuantity(quantity)}
                    </span>
                    <span className="min-w-11 text-[15px] font-medium text-muted-foreground">
                      {unitWord(line.unit, quantity)}
                    </span>
                  </>
                );
                const rowClass =
                  "flex min-h-16 w-full items-center gap-2.5 px-4 py-2.5 text-left";
                const error = errors.get(line.id);
                return (
                  <li key={line.id} className="border-t">
                    {readOnly ? (
                      <div className={rowClass}>{row}</div>
                    ) : (
                      <button
                        type="button"
                        aria-haspopup={isNew ? "dialog" : undefined}
                        aria-expanded={isNew ? undefined : open === line.id}
                        className={cn(
                          rowClass,
                          "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                        )}
                        onClick={() => {
                          if (isNew) {
                            setNewName(line);
                            setNewNameOpen(true);
                          } else {
                            setOpen(open === line.id ? null : line.id);
                          }
                        }}
                      >
                        {row}
                      </button>
                    )}
                    {!readOnly && open === line.id && !isNew && (
                      <div className="flex flex-col gap-2.5 px-4 pb-3.5">
                        <QuantityControl
                          name={line.name}
                          unit={line.unit}
                          value={quantity}
                          onChange={(q) => count(line, q)}
                        />
                        <Button
                          size="cta"
                          className="h-12 bg-sage-text text-base hover:bg-sage-text"
                          onClick={(event) => {
                            // Done goes as the editor closes, so focus
                            // goes back to the line's row.
                            event.currentTarget
                              .closest("li")
                              ?.querySelector("button")
                              ?.focus();
                            setOpen(null);
                          }}
                        >
                          Done
                        </Button>
                      </div>
                    )}
                    {error && (
                      <p role="alert" className={cn(errorText, "px-4 pb-3")}>
                        {error}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        {!toList && (
          <button
            type="button"
            className="flex min-h-13 items-center gap-2 border-t px-4 text-left text-[15px] font-semibold text-primary-text outline-none first:border-t-0 focus-visible:ring-3 focus-visible:ring-ring/50"
            onClick={() => openPicker({ kind: "add" })}
          >
            <PlusIcon
              aria-hidden="true"
              className="size-[18px] text-primary"
              strokeWidth={2.5}
            />
            Add item
          </button>
        )}
      </section>

      <div className={stickyFooter}>
        {submitted ? (
          <Button size="cta" className="flex-col gap-0" onClick={toOrderList}>
            Open order list
            {toList && <Busy text={busy} />}
          </Button>
        ) : (
          <Button
            size="cta"
            className="flex-col gap-0"
            disabled={unread > 0 || newCount > 0 || lines.length === 0}
            onClick={toOrderList}
          >
            Submit inventory
            {toList ? (
              <Busy text={busy} />
            ) : unread > 0 ? (
              <span className="text-sm leading-[18px] font-medium tabular-nums">
                {unread === 1 ? "1 new page" : `${unread} new pages`} to read
              </span>
            ) : (
              newCount > 0 && (
                <span className="text-sm leading-[18px] font-medium tabular-nums">
                  {newCount === 1 ? "1 new name" : `${newCount} new names`} to
                  sort out
                </span>
              )
            )}
          </Button>
        )}
        {/* A change inside the button isn't announced, so this says it. */}
        <span role="status" className="sr-only">
          {toList && busy}
        </span>
        {submitError && (
          <p role="alert" className={cn(errorText, "pt-2")}>
            {submitError}
          </p>
        )}
      </div>

      {photos.length > 0 && (
        <ViewSheet photos={photos} open={viewing} onOpenChange={setViewing} />
      )}
      <NewNameSheet
        date={date}
        line={newName}
        vendors={vendors}
        open={newNameOpen}
        onOpenChange={setNewNameOpen}
        onPickItem={(line) => {
          setNewNameOpen(false);
          openPicker({ kind: "pick", line });
        }}
      />
      <ItemPicker
        date={date}
        mode={picker}
        guide={guide}
        counted={counted}
        open={pickerOpen}
        onOpenChange={setPickerOpen}
      />
    </div>
  );
}

// The line under the footer's button while it waits.
function Busy({ text }: { text: string }) {
  return (
    <span className="flex items-center gap-1.5 text-sm leading-[18px] font-medium">
      <LoaderCircleIcon
        aria-hidden="true"
        className="size-3.5 animate-spin motion-reduce:animate-none"
      />
      {text}
    </span>
  );
}
