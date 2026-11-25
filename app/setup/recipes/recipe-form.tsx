"use client";

import { useOptimistic, useState, useTransition } from "react";
import { cn } from "cn";
import {
  CONTAINERS,
  Stepper,
  caption,
  card,
  choice,
  errorText,
  containerName,
  inContainer,
  overline,
  quarters,
  smallCaption,
  specialTag,
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import type { recipe } from "@/db/schema";
import { TextField } from "../text-field";
import { saveRecipe, switchRecipeType } from "./actions";

type Recipe = Pick<
  typeof recipe.$inferSelect,
  | "id"
  | "name"
  | "prepType"
  | "container"
  | "containersPerBatch"
  | "servingsPerBatch"
  | "par"
  | "minLevel"
  | "prepMinutes"
  | "active"
>;
type Container = Recipe["container"];
type Patch = Omit<Parameters<typeof saveRecipe>[0], "id" | "name">;

// Mirror inputSchema's caps in ./actions.ts.
const MAX_NAME = 80;
const MAX_AMOUNT = 999;
const MAX_SERVINGS = 999;
const MIN_MINUTES = 5;
const MAX_MINUTES = 720;

// The container tiles, grouped as on a kitchen shelf, with short labels; each
// radio's accessible name is the full one from CONTAINERS.
const GROUPS: [string, [Container, string][]][] = [
  [
    "Hotel pan",
    [
      ["sixth_pan_2_5in", '⅙ 2½"'],
      ["sixth_pan_4in", '⅙ 4"'],
      ["sixth_pan_6in", '⅙ 6"'],
      ["third_pan_2_5in", '⅓ 2½"'],
      ["third_pan_4in", '⅓ 4"'],
      ["third_pan_6in", '⅓ 6"'],
      ["half_pan_2_5in", '½ 2½"'],
      ["half_pan_4in", '½ 4"'],
      ["half_pan_6in", '½ 6"'],
      ["full_pan_2_5in", 'Full 2½"'],
      ["full_pan_4in", 'Full 4"'],
      ["full_pan_6in", 'Full 6"'],
    ],
  ],
  [
    "Deli",
    [
      ["pint_deli", "Pint"],
      ["quart_deli", "Quart"],
    ],
  ],
  [
    "Cambro",
    [
      ["cambro_2qt", "2 qt"],
      ["cambro_4qt", "4 qt"],
      ["cambro_6qt", "6 qt"],
      ["cambro_8qt", "8 qt"],
      ["cambro_12qt", "12 qt"],
      ["cambro_22qt", "22 qt"],
    ],
  ],
  [
    "Other",
    [
      ["squeeze_bottle", "Squeeze bottle"],
      ["each", "Each (portions)"],
    ],
  ],
];

const KINDS = {
  forecast: {
    label: "Forecast",
    help: "Prepped from tonight's dish forecast · goes on dishes as servings",
  },
  par: {
    label: "Par",
    help: "Kept stocked, like condiments · servers refill these without ringing them in, so they aren't on dishes",
  },
} as const;

async function save(input: Parameters<typeof saveRecipe>[0]) {
  try {
    return await saveRecipe(input);
  } catch {
    // The request itself failed, such as on a dropped connection.
    return { error: "Couldn't save. Try again." };
  }
}

function servings(n: number) {
  return `${n} ${n === 1 ? "serving" : "servings"}`;
}

// "Short rib and Half chicken", "A, B and C".
function names(list: string[]) {
  return list.length < 2
    ? list.join("")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

// The selected recipe. Everything but the name and type saves per tap, shown
// at once and put back with an error if the save fails, as on Count. The
// name saves on blur or Enter; the type saves after the chef confirms it.
export function RecipeForm({
  saved,
  special,
  usedIn,
}: {
  saved: Recipe;
  special: boolean;
  usedIn: { name: string; active: boolean; servings: number }[];
}) {
  const [, startTransition] = useTransition();
  // Held through the type switch and the re-render after it, so the amounts,
  // built from the type, can't be tapped while it changes.
  const [switching, startSwitch] = useTransition();
  // A failed save's message, kept until the next tap: Next runs a client's
  // Server Actions one at a time, so saves return in tap order and a later
  // one that succeeds doesn't hide an earlier failure.
  const [error, setError] = useState<string | null>(null);
  // A successful save re-renders the page with the saved recipe; a failed
  // one is read from saved at once, since React holds the optimistic values
  // until every save under way finishes, so the next tap starts from what
  // is saved.
  const [shown, addPatch] = useOptimistic(saved, (r, patch: Patch) => ({
    ...r,
    ...patch,
  }));
  const r = error ? saved : shown;
  const forecast = r.prepType === "forecast";
  // Counted pieces step whole; containers by halves, as batches are made.
  const step = r.container === "each" ? 1 : 0.5;

  function patch(fields: Patch) {
    setError(null);
    startTransition(async () => {
      addPatch(fields);
      const result = await save({ id: saved.id, ...fields });
      if (result) setError(result.error);
    });
  }

  // Moving to or from counted pieces changes what every container number
  // means, so they start again. Each is its own radio group, so arrowing
  // through the containers never reaches it.
  function pickContainer(to: Container) {
    if ((to === "each") === (r.container === "each")) {
      patch({ container: to });
      return;
    }
    const batch =
      to === "each" ? Math.min(MAX_AMOUNT, r.servingsPerBatch ?? 12) : 2;
    patch({
      container: to,
      containersPerBatch: batch,
      par: forecast ? null : batch * 2,
      minLevel: null,
    });
  }

  const inUnit = (label: string, help: string, value: number): Row => ({
    label,
    help,
    value,
    unit: containerName(value, r.container),
    spoken: inContainer(value, r.container),
  });
  const batch: Row = {
    ...inUnit(
      "Containers per batch",
      "What one batch fills",
      r.containersPerBatch,
    ),
    fewer:
      r.containersPerBatch > step
        ? { containersPerBatch: r.containersPerBatch - step }
        : undefined,
    more:
      r.containersPerBatch + step <= MAX_AMOUNT
        ? { containersPerBatch: r.containersPerBatch + step }
        : undefined,
  };
  const prepTime: Row = {
    label: "Prep time",
    help: "Longest first on the prep list",
    value: r.prepMinutes,
    unit: "min",
    spoken: `${r.prepMinutes} minutes`,
    fewer:
      r.prepMinutes - 5 >= MIN_MINUTES
        ? { prepMinutes: r.prepMinutes - 5 }
        : undefined,
    more:
      r.prepMinutes + 5 <= MAX_MINUTES
        ? { prepMinutes: r.prepMinutes + 5 }
        : undefined,
  };
  // An amount that can be off (null): − below one step turns it off, and +
  // from off starts at one step.
  const optional = (
    key: "par" | "minLevel",
    label: string,
    on: string,
    off: string,
    max: number,
  ): Row => {
    const value = r[key];
    const next = (value ?? 0) + step;
    return {
      ...(value === null
        ? { label, help: off, value, unit: "", spoken: "Off" }
        : inUnit(label, on, value)),
      fewer:
        value === null
          ? undefined
          : { [key]: value > step ? value - step : null },
      more: next <= max ? { [key]: next } : undefined,
    };
  };

  let rows: Row[];
  if (forecast) {
    const perBatch = r.servingsPerBatch ?? 1;
    rows = [
      {
        label: "Servings per batch",
        help: "Plates one batch covers",
        value: perBatch,
        unit: perBatch === 1 ? "serving" : "servings",
        spoken: servings(perBatch),
        fewer: perBatch > 1 ? { servingsPerBatch: perBatch - 1 } : undefined,
        more:
          perBatch < MAX_SERVINGS
            ? { servingsPerBatch: perBatch + 1 }
            : undefined,
      },
      batch,
      // An optional floor: on a slow night the app still preps up to it.
      optional(
        "par",
        "Minimum before service",
        "Always start service with at least this",
        "Off · the forecast alone decides",
        MAX_AMOUNT,
      ),
      prepTime,
    ];
  } else {
    const par = r.par ?? step;
    rows = [
      {
        ...inUnit("Par", "Made back up to this", par),
        // Lowering par below "prep when below" lowers that with it, since
        // recipe_amounts keeps min_level <= par.
        fewer:
          par > step
            ? {
                par: par - step,
                ...(r.minLevel !== null &&
                  r.minLevel > par - step && { minLevel: par - step }),
              }
            : undefined,
        more: par + step <= MAX_AMOUNT ? { par: par + step } : undefined,
      },
      optional(
        "minLevel",
        "Prep when below",
        "Skipped until on hand drops below this",
        "Off · topped up to par every day",
        par,
      ),
      batch,
      prepTime,
    ];
  }

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col gap-1">
          <p className={cn(overline, "text-primary-text")}>Recipe</p>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-3xl font-semibold tracking-tight">
              {saved.name}
            </h1>
            {forecast && special && <span className={specialTag}>Special</span>}
          </div>
        </div>
        <p className={smallCaption}>Changes save automatically</p>
      </header>
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}

      <section aria-label="Details" className={cn(card, "gap-4")}>
        <TextField
          id="recipe-name"
          label="Recipe name"
          saved={saved.name}
          maxLength={MAX_NAME}
          invalid="Enter the recipe's name."
          check={(value) => value.length > 0}
          onSave={(value) => save({ id: saved.id, name: value })}
        />
        <Kind
          recipe={r}
          usedIn={usedIn}
          pending={switching}
          startTransition={startSwitch}
        />
        <fieldset disabled={switching} className="flex flex-col gap-1.5">
          <legend className={cn(overline, "mb-1.5")}>
            Stored and counted in
          </legend>
          {GROUPS.map(([group, options]) => (
            <div key={group} className="flex flex-wrap items-center gap-1.5">
              <span className={cn(smallCaption, "w-20 shrink-0")}>{group}</span>
              {options.map(([value, label]) => (
                <label
                  key={value}
                  className={cn(
                    choice,
                    "min-h-11 rounded-full px-3 text-sm has-disabled:cursor-not-allowed has-disabled:opacity-50",
                  )}
                >
                  <input
                    type="radio"
                    name={value === "each" ? "container-each" : "container"}
                    value={value}
                    aria-label={CONTAINERS[value].one}
                    checked={r.container === value}
                    onChange={() => pickContainer(value)}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </div>
          ))}
        </fieldset>
        <div className="flex items-center justify-between gap-4 border-t pt-4">
          <div>
            <p
              id="recipe-active"
              className="text-[17px] leading-[22px] font-semibold"
            >
              In use
            </p>
            <p className={caption}>
              {!r.active
                ? "Hidden from Count and Prep · history is kept"
                : forecast && special
                  ? "Only specials use this · drops off the prep list when they come off the menu"
                  : "Shows on Count and the prep list"}
            </p>
          </div>
          <Switch
            aria-labelledby="recipe-active"
            checked={r.active}
            onCheckedChange={(active) => patch({ active })}
          />
        </div>
      </section>

      <section aria-label="Amounts" className={cn(card, "gap-0")}>
        <fieldset disabled={switching} className="contents">
          {rows.map((row) => (
            <div
              key={row.label}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b py-2.5 first:pt-0"
            >
              <div className="min-w-40 flex-1">
                <p className="text-[17px] leading-[22px] font-semibold">
                  {row.label}
                </p>
                <p className={caption}>{row.help}</p>
              </div>
              <div className="flex items-center gap-2">
                <Stepper
                  value={row.value === null ? "Off" : quarters(row.value)}
                  spoken={row.spoken}
                  fewer={`Lower ${row.label.toLowerCase()}`}
                  more={`Raise ${row.label.toLowerCase()}`}
                  onFewer={row.fewer && (() => patch(row.fewer!))}
                  onMore={row.more && (() => patch(row.more!))}
                />
                <span className="w-24 text-[15px] font-semibold">
                  {row.value === null ? "" : row.unit}
                </span>
              </div>
            </div>
          ))}
        </fieldset>
        {forecast && r.container !== "each" && r.servingsPerBatch !== null && (
          <p className="pt-3 text-[15px] leading-5 font-semibold tabular-nums">
            ={" "}
            {servings(
              Math.round((r.servingsPerBatch / r.containersPerBatch) * 10) / 10,
            )}{" "}
            per {CONTAINERS[r.container].one}
          </p>
        )}
        <div className="flex flex-col gap-1 pt-3.5">
          <p className={overline}>Used in</p>
          <p className={caption}>
            {!forecast
              ? "Par items aren't added to dishes"
              : usedIn.length
                ? usedIn
                    .map(
                      (d) =>
                        `${d.name} (${servings(d.servings)}${d.active ? "" : ", off the menu"})`,
                    )
                    .join(" · ")
                : "Not on any dish yet · add it to each dish that uses it; the forecast preps none until then"}
          </p>
        </div>
      </section>
    </>
  );
}

type Row = {
  label: string;
  help: string;
  value: number | null;
  unit: string;
  spoken: string;
  // What − and + save; left out where the amount stops.
  fewer?: Patch;
  more?: Patch;
};

// "Prepped by", with the confirm the type switch needs: switching to par takes
// the recipe off its dishes, and switching to forecast leaves it on none.
function Kind({
  recipe: r,
  usedIn,
  pending,
  startTransition,
}: {
  recipe: Recipe;
  usedIn: { name: string }[];
  pending: boolean;
  startTransition: React.TransitionStartFunction;
}) {
  const [confirm, setConfirm] = useState<Recipe["prepType"] | null>(null);
  const [error, setError] = useState<string | null>(null);

  function switchTo(to: Recipe["prepType"]) {
    setError(null);
    startTransition(async () => {
      const result = await switchRecipeType({ id: r.id, to }).catch(() => ({
        error: "Couldn't save. Try again.",
      }));
      if (result) setError(result.error);
      else setConfirm(null);
    });
  }

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className={cn(overline, "mb-1.5")}>Prepped by</legend>
      <div className="flex flex-wrap gap-1.5">
        {(["forecast", "par"] as const).map((kind) => (
          <label
            key={kind}
            className={cn(choice, "min-h-11 rounded-full px-4")}
          >
            {/* Checked follows the saved type, so the other stays unchecked
                until the switch is confirmed and saved. */}
            <input
              type="radio"
              name="prep-type"
              value={kind}
              checked={r.prepType === kind}
              onChange={() => {
                setError(null);
                setConfirm(kind);
              }}
              className="sr-only"
            />
            {KINDS[kind].label}
          </label>
        ))}
      </div>
      <p className={caption}>{KINDS[r.prepType].help}</p>
      {confirm && confirm !== r.prepType && (
        <section
          role="alert"
          className="mt-1.5 flex flex-col gap-2.5 rounded-2xl border-[1.5px] border-primary bg-primary-tint px-4 py-3.5"
        >
          <div>
            <p className="font-semibold text-primary-text-strong">
              Switch {r.name} to {confirm}?
            </p>
            <p className={cn(caption, "text-foreground")}>
              {confirm === "par"
                ? usedIn.length
                  ? `It comes off ${names(usedIn.map((d) => d.name))}, since par items aren't on dishes. It's then made back up to par each day.`
                  : "It's then made back up to par each day, not prepped from the forecast."
                : "Forecast recipes are prepped from the dishes that use them. Add it to each dish that uses it, with its servings per plate; until then the forecast preps none of it."}
            </p>
          </div>
          <div className="flex gap-2">
            <Button
              size="cta"
              className="flex-1"
              disabled={pending}
              onClick={() => switchTo(confirm)}
            >
              Switch to {confirm}
            </Button>
            <Button
              variant="outline"
              size="cta"
              className="flex-1 border-[1.5px] bg-card"
              disabled={pending}
              onClick={() => setConfirm(null)}
            >
              Keep {r.prepType}
            </Button>
          </div>
          {error && (
            <p role="alert" className={errorText}>
              {error}
            </p>
          )}
        </section>
      )}
    </fieldset>
  );
}
