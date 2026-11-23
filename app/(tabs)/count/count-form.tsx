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
import { LoaderCircleIcon } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import type { containerEnum } from "@/db/schema";
import type { Tonight } from "@/lib/tonight";
import { Stepper, caption, section } from "../shared";
import { saveCount } from "./actions";

type Recipe = Tonight["recipes"][number];

const PARTS = [
  [0.25, "¼"],
  [0.5, "½"],
  [0.75, "¾"],
] as const;

// Counts stay under this; saveCount's schema holds the same cap.
const MAX = 1000;

// What cooks call each container, for one and for several.
const CONTAINERS: Record<
  (typeof containerEnum.enumValues)[number],
  { one: string; many: string }
> = {
  sixth_pan_2_5in: { one: '⅙ pan 2½"', many: '⅙ pans 2½"' },
  sixth_pan_4in: { one: '⅙ pan 4"', many: '⅙ pans 4"' },
  sixth_pan_6in: { one: '⅙ pan 6"', many: '⅙ pans 6"' },
  third_pan_2_5in: { one: '⅓ pan 2½"', many: '⅓ pans 2½"' },
  third_pan_4in: { one: '⅓ pan 4"', many: '⅓ pans 4"' },
  third_pan_6in: { one: '⅓ pan 6"', many: '⅓ pans 6"' },
  half_pan_2_5in: { one: '½ pan 2½"', many: '½ pans 2½"' },
  half_pan_4in: { one: '½ pan 4"', many: '½ pans 4"' },
  half_pan_6in: { one: '½ pan 6"', many: '½ pans 6"' },
  full_pan_2_5in: { one: 'full pan 2½"', many: 'full pans 2½"' },
  full_pan_4in: { one: 'full pan 4"', many: 'full pans 4"' },
  full_pan_6in: { one: 'full pan 6"', many: 'full pans 6"' },
  pint_deli: { one: "pint deli", many: "pint delis" },
  quart_deli: { one: "qt deli", many: "qt delis" },
  cambro_2qt: { one: "2 qt Cambro", many: "2 qt Cambros" },
  cambro_4qt: { one: "4 qt Cambro", many: "4 qt Cambros" },
  cambro_6qt: { one: "6 qt Cambro", many: "6 qt Cambros" },
  cambro_8qt: { one: "8 qt Cambro", many: "8 qt Cambros" },
  cambro_12qt: { one: "12 qt Cambro", many: "12 qt Cambros" },
  cambro_22qt: { one: "22 qt Cambro", many: "22 qt Cambros" },
  squeeze_bottle: { one: "squeeze bottle", many: "squeeze bottles" },
  each: { one: "portion", many: "portions" },
};

export function CountForm({
  date,
  recipes,
}: {
  date: string;
  recipes: Recipe[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // A failed save's message, by recipe id.
  const [errors, setErrors] = useState(new Map<number, string>());
  // Each recipe's latest tap, so an earlier save that returns late can't set
  // or clear that recipe's message.
  const taps = useRef(new Map<number, number>());
  // Set when Build prep list is tapped while counts are still saving, and
  // cleared if one of them fails, so its message is seen. The button shows a
  // loader meanwhile.
  const [toPrep, setToPrep] = useState(false);
  // The counts from the last render, with each change shown while it saves.
  // A successful save re-renders the page with the saved counts. React holds
  // every optimistic change until all the saves under way finish, so a recipe
  // whose save failed is read from the last render instead (current), at once.
  const [amounts, setAmount] = useOptimistic(
    new Map(recipes.map((r) => [r.id, r.amount])),
    (shown, [id, amount]: [number, number]) => new Map(shown).set(id, amount),
  );

  // Next can keep this form's state when the chef leaves Count, so a wait to
  // open Prep is dropped on leaving. A failed save's message stays until that
  // recipe is tapped again, even if it lands while the chef is away: its count
  // has already fallen back.
  useLayoutEffect(() => () => setToPrep(false), []);

  // A navigation goes ahead of saves still waiting their turn, so Prep opens
  // once they are done. The loader stays until Count is left, which clears it.
  useEffect(() => {
    if (!pending && toPrep) router.push("/prep");
  }, [pending, toPrep, router]);

  // Sends the whole amount rather than the change, so the last tap wins
  // whatever happened to earlier saves; Next sends actions one at a time.
  function count({ id, name }: Recipe, amount: number) {
    const tap = (taps.current.get(id) ?? 0) + 1;
    taps.current.set(id, tap);
    setErrors((shown) => withError(shown, id, null));
    startTransition(async () => {
      setAmount([id, amount]);
      let result: { error: string } | null;
      try {
        result = await saveCount({ date, recipeId: id, amount });
      } catch {
        // The request itself failed, such as on a dropped connection.
        result = { error: "Couldn't save. Try again." };
      }
      // A later tap of this recipe has its own save, which decides its message.
      if (taps.current.get(id) !== tap) return;
      if (result) setToPrep(false);
      setErrors((shown) =>
        withError(shown, id, result && `${name}: ${result.error}`),
      );
    });
  }

  const current = (r: Recipe) =>
    errors.has(r.id) ? r.amount : (amounts.get(r.id) ?? null);
  const total = recipes.length;
  const counted = recipes.filter((r) => current(r) !== null).length;
  const missing = total - counted;

  return (
    <>
      <div className="flex flex-col gap-1 pb-1">
        <p className={caption}>
          {counted} of {total} counted · carry-over prep
        </p>
        {/* Hidden from screen readers: the line above says the same. */}
        <div
          aria-hidden="true"
          className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
        >
          <div
            className="h-full rounded-full bg-primary"
            style={{ width: `${total ? (counted / total) * 100 : 0}%` }}
          />
        </div>
      </div>

      {recipes.map((r) => {
        // item_count_amount doesn't hold amounts to quarters, and a recipe's
        // container can become each, so a saved amount is snapped to what the
        // stepper and partials can send.
        const saved = current(r);
        const step = r.container === "each" ? 1 : 4;
        const amount = saved === null ? null : Math.round(saved * step) / step;
        const whole = amount === null ? null : Math.floor(amount);
        // Quarters are exact in binary, so the remainder is too.
        const part = amount === null ? 0 : amount % 1;
        const { one, many } = CONTAINERS[r.container];
        const unit = amount === 1 ? one : many;
        const note =
          r.prepType === "forecast"
            ? r.par !== null && `minimum ${r.par}`
            : `par ${r.par}${r.minLevel !== null ? ` · prep under ${r.minLevel}` : ""}`;
        const error = errors.get(r.id);
        return (
          <section key={r.id} aria-label={r.name} className={section}>
            <div>
              <h2 className="text-lg font-semibold">{r.name}</h2>
              <p className={caption}>
                {many.charAt(0).toUpperCase() + many.slice(1)}
                {note && ` · ${note}`}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {/* Uncounted shows —; − on it counts 0. */}
              <Stepper
                value={whole}
                spoken={
                  amount === null
                    ? "Not counted"
                    : `${whole}${part ? ` and ${PARTS.find(([p]) => p === part)?.[1]}` : ""} ${unit}`
                }
                fewer={`One less ${r.name}`}
                more={`One more ${r.name}`}
                onFewer={
                  amount === 0
                    ? undefined
                    : () =>
                        count(r, amount === null ? 0 : Math.max(0, amount - 1))
                }
                onMore={
                  (amount ?? 0) + 1 < MAX
                    ? () => count(r, (amount ?? 0) + 1)
                    : undefined
                }
              />
              <span className="text-lg font-semibold">{unit}</span>
            </div>
            {r.container !== "each" && (
              <div
                role="group"
                aria-label={`Partial ${one}`}
                className="flex items-center gap-1.5"
              >
                <span className={cn(caption, "mr-0.5")}>Partial</span>
                {PARTS.map(([p, label]) => {
                  return (
                    <button
                      key={p}
                      type="button"
                      aria-pressed={part === p}
                      onClick={() =>
                        count(r, (whole ?? 0) + (part === p ? 0 : p))
                      }
                      className="min-h-11 min-w-12 rounded-full border-[1.5px] bg-card px-2.5 text-[15px] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:border-2 aria-pressed:border-primary aria-pressed:bg-primary-tint aria-pressed:text-primary-text-strong"
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
            {error && (
              <p
                role="alert"
                className={cn(caption, "text-primary-text-strong")}
              >
                {error}
              </p>
            )}
          </section>
        );
      })}

      {/* Sticks just above the tab bar; the bottom offset is TabBar's height
          (components/tab-bar.tsx: pt-2, min-h-14 links, its pb), and -mb-4
          cancels the tabs layout's pb-4 so it rests in the same place at the
          end of the list. */}
      <div className="sticky bottom-[calc(4rem_+_max(1.5rem,env(safe-area-inset-bottom)))] -mx-4 mt-auto -mb-4 bg-background px-4 pt-3 pb-4">
        <Link
          href="/prep"
          onClick={(event) => {
            // Opening in a new tab is left to the browser, as Link does.
            if (
              !pending ||
              event.metaKey ||
              event.ctrlKey ||
              event.shiftKey ||
              event.altKey ||
              event.button !== 0
            ) {
              return;
            }
            event.preventDefault();
            setToPrep(true);
          }}
          className={cn(buttonVariants({ size: "cta" }), "flex-col gap-0")}
        >
          Build prep list
          {toPrep ? (
            <span className="flex items-center gap-1.5 text-sm leading-[18px] font-medium">
              <LoaderCircleIcon
                aria-hidden="true"
                className="size-3.5 animate-spin motion-reduce:animate-none"
              />
              Saving counts…
            </span>
          ) : (
            missing > 0 && (
              <span className="text-sm leading-[18px] font-medium tabular-nums">
                {missing} not counted · will prep as 0 on hand
              </span>
            )
          )}
        </Link>
        {/* A change inside the link isn't announced, so this says it. */}
        <span role="status" className="sr-only">
          {toPrep && "Saving counts…"}
        </span>
      </div>
    </>
  );
}

// errors with recipe id's message set, or removed when message is null.
function withError(
  errors: Map<number, string>,
  id: number,
  message: string | null,
) {
  if (message === null && !errors.has(id)) return errors;
  const next = new Map(errors);
  if (message === null) next.delete(id);
  else next.set(id, message);
  return next;
}
