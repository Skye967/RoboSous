"use client";

import { useLayoutEffect, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { cn } from "cn";
import {
  Stepper,
  backTo,
  caption,
  choice,
  errorText,
  section,
  smallCaption,
  stickyFooter,
  textInput,
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import type { GuideItem } from "@/lib/order";
import { deleteGuideItem, saveGuideItem } from "./actions";

// Mirror inputSchema's text and par bounds in ./actions.ts.
const MAX_TEXT = 80;
const PAR_LIMIT = 1000000;
const step = (n: number) => Math.round(n * 1e6) / 1e6;

// The units a chef picks from, with their plural; mirrors GuideRow's unit in
// db/seed.ts. An item can have another unit, such as an imported one, which
// is offered beside these and reads the same for one or several.
const UNITS: Record<string, string> = {
  case: "cases",
  lb: "lb",
  each: "each",
  bunch: "bunches",
  bag: "bags",
  jar: "jars",
  jug: "jugs",
};

// A radio drawn as a pill, sized to its label, so a row of vendors or units
// wraps.
const pill = cn(choice, "min-h-11 rounded-full px-3.5");

type Result = Awaited<ReturnType<typeof saveGuideItem>>;

// Add item, or Edit item when given one. Saved by Save item, which steps back
// to the guide; deleting asks first.
export function ItemForm({
  item,
  vendors,
}: {
  item?: GuideItem;
  vendors: string[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const initial = {
    name: item?.name ?? "",
    vendor: item?.vendorName ?? null,
    // A new vendor's name while "New vendor" is picked, else null. Picked
    // at the start when there is no vendor to pick.
    newVendor: vendors.length === 0 ? "" : (null as string | null),
    unit: item?.unit ?? null,
    par: item?.par ?? 1,
    noPar: item ? item.par === null : false,
  };
  const [fields, setFields] = useState(initial);
  const { name, vendor, newVendor, unit, par, noPar } = fields;
  // Messages for fields whose value is wrong; the save's own error is apart.
  const [invalid, setInvalid] = useState<{
    name?: string;
    vendor?: string;
    unit?: string;
  }>({});
  // A field's message goes once the chef changes that field.
  const set = (change: Partial<typeof initial>) => {
    setFields((f) => ({ ...f, ...change }));
    setInvalid((i) => ({
      name: "name" in change ? undefined : i.name,
      vendor:
        "vendor" in change || "newVendor" in change ? undefined : i.vendor,
      unit: "unit" in change ? undefined : i.unit,
    }));
  };
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Set once a save or delete succeeds, so the buttons stay off while the
  // guide loads.
  const [done, setDone] = useState(false);

  // Next can keep this form's state when the chef leaves it, so it is put
  // back as loaded on leaving: Add item opens empty again, and Delete's
  // question is closed.
  useLayoutEffect(
    () => () => {
      setFields(initial);
      setInvalid({});
      setError(null);
      setConfirming(false);
      setDone(false);
    },
    // initial is fixed for this form: the page keys it on what it loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const units = Object.keys(UNITS);
  if (unit !== null && !Object.hasOwn(UNITS, unit)) units.push(unit);
  const unitWord =
    unit === null
      ? ""
      : par === 1
        ? unit
        : Object.hasOwn(UNITS, unit)
          ? UNITS[unit]
          : unit;

  // Runs a save or delete; a successful save steps back to the guide, and a
  // delete redirects there from the server. failed is the message when the
  // request itself fails.
  function run(send: () => Promise<Result>, failed: string) {
    const path = window.location.pathname;
    setError(null);
    startTransition(async () => {
      let result: Result;
      try {
        result = await send();
      } catch (error) {
        // Next rejects the call with its redirect signal, which it must
        // handle itself.
        unstable_rethrow(error);
        // The request itself failed, such as on a dropped connection or
        // after a deploy replaced the action; the edits stay on screen.
        result = { error: failed };
      }
      // The chef may have left while it saved; the save still counts, but
      // neither the error nor the step back applies.
      if (window.location.pathname !== path) return;
      if (!result) {
        setDone(true);
        backTo(router, "/order/guide");
      } else if (result.field === "name") {
        setInvalid({ name: result.error });
      } else {
        setError(result.error);
      }
    });
  }

  function save() {
    const vendorName = (newVendor ?? vendor ?? "").trim();
    const checks = {
      // A name, vendor or unit over MAX_TEXT can only come from the
      // database, since the inputs stop at it; a picked one can't be edited,
      // so the chef picks another.
      name: !name.trim()
        ? "Enter the item's name."
        : name.trim().length > MAX_TEXT
          ? `Keep the name to ${MAX_TEXT} characters.`
          : undefined,
      vendor: !vendorName
        ? newVendor !== null
          ? "Enter the vendor's name."
          : "Pick a vendor."
        : vendorName.length > MAX_TEXT
          ? "Pick another vendor."
          : undefined,
      unit: !unit
        ? "Pick a unit."
        : unit.length > MAX_TEXT
          ? "Pick another unit."
          : undefined,
    };
    setInvalid(checks);
    if (checks.name || checks.vendor || checks.unit) return;
    run(
      () =>
        saveGuideItem({
          id: item?.id,
          name,
          vendor: vendorName,
          unit: unit!,
          par: noPar ? null : par,
        }),
      "Couldn't save. Try again.",
    );
  }

  return (
    // Submitted from onSubmit, not a function `action`: React resets a form
    // after a function action, which would clear the radios when a save
    // returns an error.
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="flex flex-1 flex-col gap-3"
    >
      <section className={section}>
        <label htmlFor="item-name" className="text-[15px] font-semibold">
          Name
        </label>
        <input
          id="item-name"
          type="text"
          value={name}
          maxLength={MAX_TEXT}
          onChange={(event) => set({ name: event.target.value })}
          aria-invalid={invalid.name ? true : undefined}
          aria-describedby={invalid.name ? "item-name-error" : undefined}
          className={cn(textInput, "text-[17px] aria-invalid:border-primary")}
        />
        <Message id="item-name-error" text={invalid.name} />
      </section>

      <fieldset
        className={section}
        aria-describedby={invalid.vendor ? "item-vendor-error" : undefined}
      >
        {/* Floated, the legend leaves the fieldset's border, where it is
            drawn otherwise. */}
        <legend className="float-left text-[15px] font-semibold">Vendor</legend>
        <div className="flex flex-wrap gap-1.5">
          {vendors.map((v) => (
            <label key={v} className={pill}>
              <input
                type="radio"
                name="vendor"
                checked={newVendor === null && vendor === v}
                onChange={() => set({ vendor: v, newVendor: null })}
                className="sr-only"
              />
              {v}
            </label>
          ))}
          <label
            className={cn(
              pill,
              "border-dashed text-primary-text has-checked:border-solid",
            )}
          >
            <input
              type="radio"
              name="vendor"
              checked={newVendor !== null}
              onChange={() => set({ newVendor: "" })}
              className="sr-only"
            />
            + New vendor
          </label>
        </div>
        {newVendor !== null && (
          <input
            type="text"
            aria-label="New vendor's name"
            placeholder="Vendor name"
            value={newVendor}
            maxLength={MAX_TEXT}
            onChange={(event) => set({ newVendor: event.target.value })}
            className={cn(textInput, "text-[17px]")}
          />
        )}
        <Message id="item-vendor-error" text={invalid.vendor} />
      </fieldset>

      <fieldset
        className={section}
        aria-describedby={invalid.unit ? "item-unit-error" : undefined}
      >
        <legend className="float-left text-[15px] font-semibold">Unit</legend>
        <div className="flex flex-wrap gap-1.5">
          {units.map((u) => (
            <label key={u} className={pill}>
              <input
                type="radio"
                name="unit"
                checked={unit === u}
                onChange={() => set({ unit: u })}
                className="sr-only"
              />
              {u}
            </label>
          ))}
        </div>
        <Message id="item-unit-error" text={invalid.unit} />
      </fieldset>

      <section aria-label="Par" className={section}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] font-semibold">Par</p>
          <label className={pill}>
            <input
              type="checkbox"
              checked={noPar}
              onChange={(event) => set({ noPar: event.target.checked })}
              className="sr-only"
            />
            No par
          </label>
        </div>
        <p className={smallCaption}>
          How much you want on the shelf after a delivery.
        </p>
        {noPar ? (
          <p className={cn(caption, "text-primary-text-strong")}>
            You&apos;ll enter the amount on each order list.
          </p>
        ) : (
          <div className="flex items-center gap-2">
            <Stepper
              value={par}
              spoken={`${par} ${unitWord}`.trim()}
              fewer="Lower par"
              more="Raise par"
              // An imported par can be fractional, so the step down stops
              // at 0 rather than below it, and each step is rounded to 6
              // places so float noise (2.2 − 1 = 1.2000000000000002) isn't
              // shown or saved, as orderAmount rounds.
              onFewer={
                par > 0
                  ? () => set({ par: Math.max(0, step(par - 1)) })
                  : undefined
              }
              onMore={
                par + 1 < PAR_LIMIT
                  ? () => set({ par: step(par + 1) })
                  : undefined
              }
            />
            <span aria-hidden="true" className="text-lg font-semibold">
              {unitWord}
            </span>
          </div>
        )}
      </section>

      {item &&
        (confirming ? (
          <section
            aria-label="Delete item"
            className={cn(section, "border-destructive")}
          >
            <p className="text-[15px] font-semibold">Delete {item.name}?</p>
            <p className={smallCaption}>
              It&apos;s removed from your order guide for good. Past counts and
              order lists keep its name.
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="cta"
                className="flex-1 border-[1.5px] bg-card"
                onClick={() => setConfirming(false)}
              >
                Keep
              </Button>
              <Button
                size="cta"
                className="flex-1 bg-destructive hover:bg-destructive"
                disabled={pending || done}
                onClick={() =>
                  run(
                    () => deleteGuideItem({ id: item.id }),
                    "Couldn't delete. Try again.",
                  )
                }
              >
                Delete
              </Button>
            </div>
          </section>
        ) : (
          <Button
            variant="outline"
            size="cta"
            className="border-[1.5px] bg-card text-destructive hover:text-destructive"
            onClick={() => setConfirming(true)}
          >
            Delete item
          </Button>
        ))}

      <div className={stickyFooter}>
        {error && (
          <p role="alert" className={cn(errorText, "mb-2")}>
            {error}
          </p>
        )}
        <Button type="submit" size="cta" disabled={pending || done}>
          Save item
        </Button>
      </div>
    </form>
  );
}

// A field's message, read out when it appears.
function Message({ id, text }: { id: string; text?: string }) {
  return text ? (
    <p id={id} role="alert" className={errorText}>
      {text}
    </p>
  ) : null;
}
