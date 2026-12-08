"use client";

import { useId } from "react";
import { cn } from "cn";
import {
  Stepper,
  caption,
  errorText,
  pill,
  pillRow,
  section,
  smallCaption,
  textInput,
} from "@/app/(tabs)/shared";
import { MAX_TEXT, PAR_LIMIT, UNITS, round6, unitWord } from "@/lib/order";

type Fields = {
  name: string;
  vendor: string | null;
  // A new vendor's name while "New vendor" is picked, else null.
  newVendor: string | null;
  unit: string | null;
  par: number;
  noPar: boolean;
};

// Messages for fields whose value is wrong.
export type Invalid = { name?: string; vendor?: string; unit?: string };

// The fields as they start: from the item, or empty for a new one with par 1
// and "New vendor" picked when there is no vendor to pick.
export function initialFields(
  item:
    | {
        name?: string;
        vendorName?: string;
        unit?: string | null;
        par?: number | null;
      }
    | undefined,
  vendors: string[],
): Fields {
  return {
    name: item?.name ?? "",
    vendor: item?.vendorName ?? null,
    newVendor: vendors.length === 0 ? "" : null,
    unit: item?.unit ?? null,
    par: item?.par ?? 1,
    noPar: item?.par === null,
  };
}

// A change to the fields, and the messages of the fields it changes cleared.
export function changed(
  fields: Fields,
  invalid: Invalid,
  change: Partial<Fields>,
): [Fields, Invalid] {
  return [
    { ...fields, ...change },
    {
      name: "name" in change ? undefined : invalid.name,
      vendor:
        "vendor" in change || "newVendor" in change
          ? undefined
          : invalid.vendor,
      unit: "unit" in change ? undefined : invalid.unit,
    },
  ];
}

// The fields checked, with the item to save when they pass.
export function checked(fields: Fields): {
  invalid: Invalid;
  item?: { name: string; vendor: string; unit: string; par: number | null };
} {
  const { name, vendor, newVendor, unit, par, noPar } = fields;
  const vendorName = (newVendor ?? vendor ?? "").trim();
  const invalid = {
    // A name, vendor or unit over MAX_TEXT can only come from the database,
    // since the inputs stop at it; a picked one can't be edited, so the chef
    // picks another.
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
  if (invalid.name || invalid.vendor || invalid.unit) return { invalid };
  return {
    invalid,
    item: { name, vendor: vendorName, unit: unit!, par: noPar ? null : par },
  };
}

// A guide item's name, vendor, unit and par, as Edit item and Review
// inventory's Add to order guide show them. box is each field's container.
export function ItemFields({
  fields,
  invalid,
  vendors,
  onChange,
  box = section,
}: {
  fields: Fields;
  invalid: Invalid;
  vendors: string[];
  onChange: (change: Partial<Fields>) => void;
  box?: string;
}) {
  // Two forms can be in the page at once, as Next keeps a hidden screen.
  const id = useId();
  const { name, vendor, newVendor, unit, par, noPar } = fields;
  const word = unit === null ? "" : unitWord(unit, par);

  return (
    <>
      <section className={box}>
        <label htmlFor={`${id}-name`} className="text-[15px] font-semibold">
          Name
        </label>
        <input
          id={`${id}-name`}
          type="text"
          value={name}
          maxLength={MAX_TEXT}
          onChange={(event) => onChange({ name: event.target.value })}
          aria-invalid={invalid.name ? true : undefined}
          aria-describedby={invalid.name ? `${id}-name-error` : undefined}
          className={cn(textInput, "text-[17px] aria-invalid:border-primary")}
        />
        <Message id={`${id}-name-error`} text={invalid.name} />
      </section>

      <fieldset
        className={box}
        aria-describedby={invalid.vendor ? `${id}-vendor-error` : undefined}
      >
        {/* Floated, the legend leaves the fieldset's border, where it is
            drawn otherwise. */}
        <legend className="float-left text-[15px] font-semibold">Vendor</legend>
        <div className={pillRow}>
          {vendors.map((v) => (
            <label key={v} className={pill}>
              <input
                type="radio"
                name="vendor"
                checked={newVendor === null && vendor === v}
                onChange={() => onChange({ vendor: v, newVendor: null })}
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
              onChange={() => onChange({ newVendor: "" })}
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
            onChange={(event) => onChange({ newVendor: event.target.value })}
            className={cn(textInput, "text-[17px]")}
          />
        )}
        <Message id={`${id}-vendor-error`} text={invalid.vendor} />
      </fieldset>

      <UnitField
        unit={unit}
        invalid={invalid.unit}
        onChange={(unit) => onChange({ unit })}
        box={box}
      />

      <section aria-label="Par" className={box}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] font-semibold">Par</p>
          <label className={pill}>
            <input
              type="checkbox"
              checked={noPar}
              onChange={(event) => onChange({ noPar: event.target.checked })}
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
              spoken={`${par} ${word}`.trim()}
              fewer="Lower par"
              more="Raise par"
              // An imported par can be fractional, so the step down stops
              // at 0 rather than below it, and each step is rounded to 6
              // places (round6) so float noise isn't shown or saved, as
              // orderAmount rounds.
              onFewer={
                par > 0
                  ? () => onChange({ par: Math.max(0, round6(par - 1)) })
                  : undefined
              }
              onMore={
                par + 1 < PAR_LIMIT
                  ? () => onChange({ par: round6(par + 1) })
                  : undefined
              }
            />
            <span aria-hidden="true" className="text-lg font-semibold">
              {word}
            </span>
          </div>
        )}
      </section>
    </>
  );
}

// The unit pills, those in UNITS and the unit picked when it is another,
// such as an imported one. As ItemFields and the order list's one-off show
// them.
export function UnitField({
  unit,
  invalid,
  onChange,
  box,
}: {
  unit: string | null;
  invalid?: string;
  onChange: (unit: string) => void;
  box: string;
}) {
  const id = useId();
  const units = Object.keys(UNITS);
  if (unit !== null && !Object.hasOwn(UNITS, unit)) units.push(unit);
  return (
    <fieldset
      className={box}
      aria-describedby={invalid ? `${id}-unit-error` : undefined}
    >
      <legend className="float-left text-[15px] font-semibold">Unit</legend>
      <div className={pillRow}>
        {units.map((u) => (
          <label key={u} className={pill}>
            <input
              type="radio"
              name={`${id}-unit`}
              checked={unit === u}
              onChange={() => onChange(u)}
              className="sr-only"
            />
            {u}
          </label>
        ))}
      </div>
      <Message id={`${id}-unit-error`} text={invalid} />
    </fieldset>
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
