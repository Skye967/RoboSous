"use client";

import {
  useEffect,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { LoaderCircleIcon } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import type { Tonight } from "@/lib/tonight";
import {
  CONTAINERS,
  Stepper,
  caption,
  errorText,
  section,
  withError,
} from "../shared";
import { buildPrepList } from "../prep/actions";
import { saveCount } from "./actions";

type Recipe = Tonight["recipes"][number];

const PARTS = [
  [0.25, "¼"],
  [0.5, "½"],
  [0.75, "¾"],
] as const;

// Counts stay under this; saveCount's schema holds the same cap.
const MAX = 1000;

export function CountForm({
  date,
  recipes,
  built,
}: {
  date: string;
  recipes: Recipe[];
  // Whether tonight's prep list exists, so the button reads Update prep list.
  built: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // A failed save's message, by recipe id.
  const [errors, setErrors] = useState(new Map<number, string>());
  // Each recipe's latest tap, so an earlier save that returns late can't set
  // or clear that recipe's message.
  const taps = useRef(new Map<number, number>());
  // Set when Build prep list is tapped, and cleared if a count saving ahead
  // of the build fails, so its message is seen, or if the build fails. The
  // button shows a loader meanwhile.
  const [toPrep, setToPrep] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  // The counts from the last render, with each change shown while it saves.
  // A successful save re-renders the page with the saved counts. React holds
  // every optimistic change until all the saves under way finish, so a recipe
  // whose save failed is read from the last render instead (current), at once.
  const [amounts, setAmount] = useOptimistic(
    new Map(recipes.map((r) => [r.id, r.amount])),
    (shown, [id, amount]: [number, number]) => new Map(shown).set(id, amount),
  );

  // Whether Count is on screen; a build that fails after the chef left
  // reads it.
  const onCount = useRef(false);

  // Next can keep this form's state when the chef leaves Count, so a wait to
  // open Prep and a failed build's message, whose cause may be fixed
  // elsewhere, are dropped on leaving, and a build failing later shows no
  // message: the next tap shows it again if the cause remains. A failed
  // save's message stays until that recipe is tapped again, even if it lands
  // while the chef is away: its count has already fallen back.
  useLayoutEffect(() => {
    onCount.current = true;
    return () => {
      onCount.current = false;
      setToPrep(false);
      setBuildError(null);
    };
  }, []);

  // A navigation goes ahead of actions still waiting their turn, so Prep
  // opens once the saves and the build are done. The loader stays until Count
  // is left, which clears it.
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

  // Next sends actions one at a time, so the build runs after the counts
  // already saving. One that fails still leaves the build to run with the
  // count last saved; the chef fixes it and builds again, which keeps the
  // chef's edits on the list.
  function build() {
    if (toPrep) return;
    setBuildError(null);
    setToPrep(true);
    startTransition(async () => {
      let result: { error: string } | null;
      try {
        result = await buildPrepList({ date });
      } catch {
        result = { error: "Couldn't build. Try again." };
      }
      if (result) {
        setToPrep(false);
        if (onCount.current) setBuildError(result.error);
      }
    });
  }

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
              <p role="alert" className={errorText}>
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
        <button
          type="button"
          onClick={build}
          className={cn(buttonVariants({ size: "cta" }), "flex-col gap-0")}
        >
          {built ? "Update prep list" : "Build prep list"}
          {toPrep ? (
            <span className="flex items-center gap-1.5 text-sm leading-[18px] font-medium">
              <LoaderCircleIcon
                aria-hidden="true"
                className="size-3.5 animate-spin motion-reduce:animate-none"
              />
              Building prep list…
            </span>
          ) : (
            missing > 0 && (
              <span className="text-sm leading-[18px] font-medium tabular-nums">
                {missing} not counted · will prep as 0 on hand
              </span>
            )
          )}
        </button>
        {/* A change inside the button isn't announced, so this says it. */}
        <span role="status" className="sr-only">
          {toPrep && "Building prep list…"}
        </span>
        {buildError && (
          <p role="alert" className={cn(errorText, "pt-2")}>
            {buildError}
          </p>
        )}
      </div>
    </>
  );
}
