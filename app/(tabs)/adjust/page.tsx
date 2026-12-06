import { Suspense } from "react";
import Link from "next/link";
import { cn } from "cn";
import { appWeather, getTonight, tonightsDate } from "@/lib/tonight";
import {
  NoRestaurant,
  Placeholder,
  bone,
  dateBar,
  formatDay,
  overline,
  resetButton,
} from "../shared";
import { AdjustForm } from "./adjust-form";

export default function Adjust() {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <header className="flex flex-col gap-1">
        <Link
          href="/"
          className={cn(resetButton, "flex items-center self-start")}
        >
          ← Today
        </Link>
        <Suspense fallback={<div className={dateBar} />}>
          <NightLabel />
        </Suspense>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Adjust tonight
        </h1>
      </header>
      <Suspense
        fallback={
          <>
            {/* The covers box above the steppers, a tinted block, not a card,
                so `bone` takes its tint. */}
            <div
              className={cn(
                bone,
                "h-18 rounded-xl bg-primary-tint from-primary-tint via-background to-primary-tint",
              )}
            />
            <Placeholder cards={["h-44", "h-40", "h-52"]} />
          </>
        }
      >
        <Tonight />
      </Suspense>
    </div>
  );
}

// "Sat · Mar 14 · dinner".
async function NightLabel() {
  const date = await tonightsDate();
  return (
    <p className={cn(overline, "font-heading text-primary-text")}>
      {formatDay(date, { weekday: "short" })} ·{" "}
      {formatDay(date, { month: "short", day: "numeric" })} · dinner
    </p>
  );
}

async function Tonight() {
  const tonight = await getTonight();
  if (!tonight) return <NoRestaurant />;
  const { date, night } = tonight;
  const app = await appWeather(tonight);
  const loaded = {
    booked: night.booked,
    walkInsApp: night.walkInsApp,
    walkInsChef: night.walkInsChef,
    tempApp: app.temp,
    tempChef: night.tempChef,
    conditionApp: app.condition,
    conditionChef: night.conditionChef,
  };

  return (
    // Next can keep a page's client state after it is left, which would show
    // old edits over newly saved values. Keyed on what it loads, including
    // the app's weather its temperature starts from, and on the restaurant's
    // createdAt, which a reset changes, the form starts afresh when that
    // changes.
    <AdjustForm
      key={JSON.stringify([tonight.createdAt, date, loaded])}
      date={date}
      loaded={loaded}
    />
  );
}
