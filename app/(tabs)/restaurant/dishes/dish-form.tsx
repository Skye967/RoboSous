"use client";

import { useOptimistic, useState, useTransition } from "react";
import { XIcon } from "lucide-react";
import { cn } from "cn";
import {
  Stepper,
  caption,
  card,
  errorText,
  overline,
  quarters,
  sageChip,
  specialChip,
  smallCaption,
  specialTag,
} from "@/app/(tabs)/shared";
import type { dish } from "@/db/schema";
import { ConfirmPanel } from "../confirm-panel";
import { switchOffRecipes } from "../recipes/actions";
import { byName, names, send, servings, servingsUnit } from "../shared";
import { TextField } from "../text-field";
import { Toggle } from "../toggle";
import { removeComponent, saveComponent, saveDish } from "./actions";

type Dish = Pick<
  typeof dish.$inferSelect,
  "id" | "name" | "posName" | "active" | "special" | "estimate"
>;
type Component = {
  recipeId: number;
  name: string;
  active: boolean;
  servings: number;
};
type Fields = Partial<Pick<Dish, "active" | "special" | "estimate">>;
type Change = { fields: Fields } | { set: Component } | { remove: number };

// Mirror the caps in ./actions.ts.
const MAX_NAME = 80;
const MAX_ESTIMATE = 999;
const MAX_SERVINGS = 99;
const SERVINGS_STEP = 0.5;

// The selected dish. Everything but the names saves per tap, shown at once
// and put back with an error if the save fails, as on Count and Recipes. The
// names save on blur or Enter.
export function DishForm({
  saved,
  components,
  addable,
  posChip,
  orphans,
}: {
  saved: Dish;
  components: Component[];
  addable: { id: number; name: string }[];
  posChip: { text: string; matched: boolean } | null;
  orphans: { id: number; name: string }[];
}) {
  const [, startTransition] = useTransition();
  // A failed save's message, kept until the next tap: Next runs a client's
  // Server Actions one at a time, so saves return in tap order and a later
  // one that succeeds doesn't hide an earlier failure.
  const [error, setError] = useState<string | null>(null);
  // As on Recipes: a failed save is read from saved at once, since React
  // holds the optimistic values until every save under way finishes.
  const both = { dish: saved, components };
  const [shown, addChange] = useOptimistic(both, (s, change: Change) => {
    if ("fields" in change) {
      const dish = { ...s.dish, ...change.fields };
      // saveDish switches a special's recipes back on with it.
      const components =
        change.fields.active && dish.special
          ? s.components.map((c) => ({ ...c, active: true }))
          : s.components;
      return { dish, components };
    }
    if ("remove" in change) {
      return {
        ...s,
        components: s.components.filter((c) => c.recipeId !== change.remove),
      };
    }
    const rest = s.components.filter((c) => c.recipeId !== change.set.recipeId);
    return { ...s, components: [...rest, change.set].sort(byName) };
  });
  const { dish: d, components: plate } = error ? both : shown;
  const toAdd = addable.filter((r) => !plate.some((c) => c.recipeId === r.id));
  // Set when the dish comes off the menu, and shown only for a special. The
  // offer reads orphans from the latest render, so it follows recipes added
  // or removed just before, and closes when the dish goes back on.
  const [offered, setOffered] = useState(false);

  function change(
    next: Change,
    request: () => Promise<{ error: string } | null>,
  ) {
    setError(null);
    startTransition(async () => {
      addChange(next);
      const result = await send(request());
      if (result) setError(result.error);
      else if (
        "fields" in next &&
        (next.fields.active !== undefined || next.fields.special !== undefined)
      ) {
        setOffered(next.fields.active === false);
      }
    });
  }
  const patch = (fields: Fields) =>
    change({ fields }, () => saveDish({ id: saved.id, ...fields }));
  const setServings = (c: Omit<Component, "servings">, servings: number) =>
    change({ set: { ...c, servings } }, () =>
      saveComponent({ dishId: saved.id, recipeId: c.recipeId, servings }),
    );

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div className="flex flex-col gap-1">
          <p className={cn(overline, "text-primary-text")}>Dish</p>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-3xl font-semibold tracking-tight">
              {saved.name}
            </h1>
            {d.special && <span className={specialTag}>Special</span>}
          </div>
        </div>
        <p className={smallCaption}>Changes save automatically</p>
      </header>
      {offered && !d.active && d.special && orphans.length > 0 && (
        <SwitchOff offer={orphans} onDone={() => setOffered(false)} />
      )}
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}

      <section aria-label="Details" className={cn(card, "gap-4")}>
        <div className="grid gap-4 md:grid-cols-2">
          <TextField
            id="dish-name"
            label="Dish name"
            saved={saved.name}
            maxLength={MAX_NAME}
            invalid="Enter the dish's name."
            check={(value) => value.length > 0}
            onSave={(value) => send(saveDish({ id: saved.id, name: value }))}
          />
          <div className="flex flex-col gap-1.5">
            <TextField
              id="dish-pos"
              label="Name in POS"
              saved={saved.posName}
              maxLength={MAX_NAME}
              invalid="Enter the name as it appears in the CSV."
              check={(value) => value.length > 0}
              onSave={(value) =>
                send(saveDish({ id: saved.id, posName: value }))
              }
            />
            {posChip && (
              <span
                className={cn(
                  "self-start",
                  posChip.matched ? sageChip : specialChip,
                )}
              >
                {posChip.text}
              </span>
            )}
          </div>
        </div>
        <Toggle
          id="dish-active"
          label="On the menu"
          help={
            d.active
              ? "Forecast and prepped for every night"
              : "Off the menu · sales history is kept"
          }
          checked={d.active}
          onChange={(active) => patch({ active })}
        />
        <Toggle
          id="dish-special"
          label="Special"
          help="Forecasts your nightly estimate until its first sale"
          checked={d.special}
          onChange={(special) => patch({ special })}
        />
        {d.special && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-[17px] leading-[22px] font-semibold">
              Starting estimate
            </p>
            <div className="flex items-center gap-2">
              <Stepper
                value={d.estimate}
                spoken={`${d.estimate} a night`}
                fewer="Lower estimate"
                more="Raise estimate"
                onFewer={
                  d.estimate > 0
                    ? () => patch({ estimate: d.estimate - 1 })
                    : undefined
                }
                onMore={
                  d.estimate < MAX_ESTIMATE
                    ? () => patch({ estimate: d.estimate + 1 })
                    : undefined
                }
              />
              <span className="w-24 text-[15px] font-semibold">/ night</span>
            </div>
          </div>
        )}
      </section>

      <section aria-label="Recipes on this plate" className={cn(card, "gap-0")}>
        <div className="pb-2.5">
          <p className="text-xl font-semibold">Recipes on this plate</p>
          <p className={caption}>
            Dishes sold × servings per plate = how much of each recipe to prep
          </p>
          <p className={smallCaption}>
            Servings per plate · condiments are par items, so they aren&apos;t
            listed on dishes
          </p>
        </div>
        {plate.length === 0 && (
          <p className={cn(caption, "border-t py-2.5")}>
            No prep recipes on this plate
          </p>
        )}
        {plate.map((c) => (
          <div
            key={c.recipeId}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t py-2.5"
          >
            <div className="min-w-40 flex-1">
              <p className="text-[17px] leading-[22px] font-semibold">
                {c.name}
              </p>
              {!c.active && <p className={caption}>Not in use · not prepped</p>}
            </div>
            <div className="flex items-center gap-2">
              <Stepper
                value={quarters(c.servings)}
                spoken={servings(c.servings)}
                fewer={`Less ${c.name} per plate`}
                more={`More ${c.name} per plate`}
                onFewer={
                  c.servings > SERVINGS_STEP
                    ? () => setServings(c, c.servings - SERVINGS_STEP)
                    : undefined
                }
                onMore={
                  c.servings < MAX_SERVINGS
                    ? () => setServings(c, c.servings + SERVINGS_STEP)
                    : undefined
                }
              />
              <span className="w-20 text-[15px] font-semibold">
                {servingsUnit(c.servings)}
              </span>
              <button
                type="button"
                aria-label={`Remove ${c.name}`}
                onClick={() =>
                  change({ remove: c.recipeId }, () =>
                    removeComponent({
                      dishId: saved.id,
                      recipeId: c.recipeId,
                    }),
                  )
                }
                className="flex size-12 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <XIcon aria-hidden="true" className="size-5 stroke-[2.5]" />
              </button>
            </div>
          </div>
        ))}
        <div className="flex flex-col gap-2 border-t pt-3">
          <p className={overline}>Add a recipe</p>
          {/* Forecast recipes in use only: par items are kept stocked, not
              plated. */}
          {toAdd.length ? (
            <div className="flex flex-wrap gap-1.5">
              {toAdd.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() =>
                    setServings(
                      { recipeId: r.id, name: r.name, active: true },
                      1,
                    )
                  }
                  className="flex min-h-11 items-center rounded-full border-[1.5px] bg-card px-4 text-[15px] font-semibold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  + {r.name}
                </button>
              ))}
            </div>
          ) : (
            <p className={caption}>
              {addable.length
                ? "Every forecast recipe is on this plate"
                : "No forecast recipes in use · add them in Recipes"}
            </p>
          )}
        </div>
      </section>
    </>
  );
}

// Offered when a special comes off the menu: its recipes that nothing else
// on the menu uses would otherwise stay on Count with no forecast.
function SwitchOff({
  offer,
  onDone,
}: {
  offer: { id: number; name: string }[];
  onDone: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <ConfirmPanel
      title={`Also switch off ${names(offer.map((r) => r.name))}?`}
      confirm="Switch off"
      cancel="Keep in use"
      onConfirm={() => {
        setError(null);
        startTransition(async () => {
          const result = await send(
            switchOffRecipes({ ids: offer.map((r) => r.id) }),
          );
          if (result) setError(result.error);
          else onDone();
        });
      }}
      onCancel={onDone}
      pending={pending}
      error={error}
    >
      Nothing else on the menu uses {offer.length === 1 ? "it" : "them"}.
      Switched-off recipes leave Count and Prep; their history is kept.
    </ConfirmPanel>
  );
}
