import { Suspense } from "react";
import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { cn } from "cn";
import { db } from "@/db";
import {
  dish,
  itemCount,
  prepItem,
  prepList,
  recipe,
  serviceForecast,
} from "@/db/schema";
import { getTonight, specialRecipes } from "@/lib/tonight";
import {
  NoRestaurant,
  Placeholder,
  dateBar,
  caption,
  formatDay,
  overline,
} from "../shared";
import { PrepList } from "./prep-list";

export default function Prep() {
  return (
    <div className="flex flex-1 flex-col gap-2.5">
      <Suspense
        fallback={
          <>
            <Title loading />
            <Placeholder cards={["h-36", "h-32", "h-30"]} />
          </>
        }
      >
        <Lines />
      </Suspense>
    </div>
  );
}

// "Sat · Mar 14 · 212 covers" above the title, once tonight is read, and a
// bar in its place while it loads.
function Title({
  date,
  covers,
  loading,
}: {
  date?: string;
  covers?: number | null;
  loading?: boolean;
}) {
  return (
    <header className="flex flex-col gap-1">
      <p className={cn(overline, "h-4 font-heading text-primary-text")}>
        {loading && <span className={dateBar} />}
        {date &&
          [
            formatDay(date, { weekday: "short" }),
            formatDay(date, { month: "short", day: "numeric" }),
            covers != null && `${covers} covers`,
          ]
            .filter(Boolean)
            .join(" · ")}
      </p>
      <h1 className="font-heading text-3xl font-semibold tracking-tight">
        Prep list
      </h1>
    </header>
  );
}

async function Lines() {
  const tonight = await getTonight();
  if (!tonight) {
    return (
      <>
        <Title />
        <NoRestaurant />
      </>
    );
  }
  const { restaurantId, date, night, prepListId, recipes } = tonight;
  const title = <Title date={date} covers={night.covers} />;
  if (prepListId === null) {
    return (
      <>
        {title}
        <p className={caption}>
          {night.covers === null ? (
            <>
              No prep list yet. Tonight&apos;s covers aren&apos;t set: set them
              on <TabLink href="/adjust">Adjust</TabLink>, then build the list
              on <TabLink href="/count">Count</TabLink>.
            </>
          ) : (
            <>
              No prep list yet. Count what&apos;s on hand, then build it on{" "}
              <TabLink href="/count">Count</TabLink>.
            </>
          )}
        </p>
      </>
    );
  }

  const [items, special, [saved]] = await Promise.all([
    db
      .select({
        recipeId: prepItem.recipeId,
        batchesApp: prepItem.batchesApp,
        batchesChef: prepItem.batchesChef,
        note: prepItem.note,
        done: prepItem.done,
      })
      .from(prepItem)
      .where(eq(prepItem.prepListId, prepListId)),
    specialRecipes(restaurantId),
    // Whether tonight's row, a count, an active recipe or a dish was saved
    // after the list was last built: buildPrepList sets prep_list's
    // updated_at to the database's now() from before it read anything, and
    // each side is compared in Postgres so no precision is lost. Any save
    // counts, even one that changes nothing: saveTonight writes the whole
    // row, weather included, saveCount writes a count tapped back to where it
    // was, and any save to an active recipe counts, a rename included. Any
    // dish counts, off the menu too, since switching one off is a save to it,
    // and any change to its recipes in Dishes saves the dish too; a recipe
    // switched to par counts through its own save.
    db
      .select({
        after: sql<boolean>`${serviceForecast.updatedAt} > ${prepList.updatedAt}
          or exists (select 1 from ${itemCount}
            where ${itemCount.serviceForecastId} = ${serviceForecast.id}
            and ${itemCount.updatedAt} > ${prepList.updatedAt})
          or exists (select 1 from ${recipe}
            where ${recipe.restaurantId} = ${serviceForecast.restaurantId}
            and ${recipe.active}
            and ${recipe.updatedAt} > ${prepList.updatedAt})
          or exists (select 1 from ${dish}
            where ${dish.restaurantId} = ${serviceForecast.restaurantId}
            and ${dish.updatedAt} > ${prepList.updatedAt})`,
      })
      .from(prepList)
      .innerJoin(
        serviceForecast,
        eq(serviceForecast.id, prepList.serviceForecastId),
      )
      .where(eq(prepList.id, prepListId)),
  ]);

  // Active recipes only, from getTonight, so one switched off since the list
  // was built drops off. One added since has no line until a rebuild, which
  // the stale note asks for.
  const byRecipe = new Map(items.map((i) => [i.recipeId, i]));
  const stale = saved.after || recipes.some((r) => !byRecipe.has(r.id));
  const lines = recipes
    .flatMap((r) => {
      const item = byRecipe.get(r.id);
      if (!item) return [];
      const { recipeId, ...line } = item;
      return [{ ...r, ...line, special: special.has(recipeId) }];
    })
    // Longest first; recipes come in id order and the sort is stable.
    .sort((a, b) => b.prepMinutes - a.prepMinutes);

  return (
    <>
      {/* In print the list's sheet has its own heading. */}
      <div className="contents print:hidden">{title}</div>
      {stale && (
        <p
          className={cn(
            caption,
            "rounded-xl bg-special-tint px-3 py-2 text-foreground print:hidden",
          )}
        >
          {night.covers === null ? (
            <>
              Tonight&apos;s covers aren&apos;t set. Set them on{" "}
              <TabLink href="/adjust">Adjust</TabLink>, then update this list on{" "}
              <TabLink href="/count">Count</TabLink>.
            </>
          ) : (
            <>
              This list is out of date. Update it on{" "}
              <TabLink href="/count">Count</TabLink>.
            </>
          )}
        </p>
      )}
      {/* Keyed on the date and the restaurant's createdAt, so a page kept
          from an earlier night, or from before a reset, starts afresh. */}
      <PrepList
        key={`${tonight.createdAt.toISOString()} ${date}`}
        date={date}
        lines={lines}
        stale={stale}
      />
    </>
  );
}

function TabLink({ href, children }: { href: string; children: string }) {
  return (
    <Link
      href={href}
      className="font-semibold text-primary-text underline underline-offset-4 hover:text-primary-text-strong"
    >
      {children}
    </Link>
  );
}
