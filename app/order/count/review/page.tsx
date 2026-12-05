import { Suspense } from "react";
import { io } from "next/cache";
import { cn } from "cn";
import {
  NoRestaurant,
  Placeholder,
  caption,
  overline,
  section,
  smallCaption,
} from "@/app/(tabs)/shared";
import { businessDate } from "@/lib/business-date";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { dayLines } from "../count";

// Review inventory: tonight's count as read from the sheet, in its order
// under its headings. Read-only so far.
export default function Review() {
  return (
    <Suspense fallback={<Placeholder cards={["h-22", "h-96"]} />}>
      <Loaded />
    </Suspense>
  );
}

async function Loaded() {
  // Keeps the clock and the database out of the build's prerender, so they
  // wait for a request.
  await io();
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="review inventory" />;
  const lines = await dayLines(place.id, businessDate(new Date(), TIME_ZONE));

  // Runs of lines under the same heading, in sheet order.
  const groups: { section: string | null; lines: typeof lines }[] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (last && last.section === line.section) last.lines.push(line);
    else groups.push({ section: line.section, lines: [line] });
  }

  return (
    <div className="flex flex-col gap-3.5">
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>Step 2 of 3</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Review inventory
        </h1>
        <p className={cn(caption, "pt-1")}>
          {lines.length === 0
            ? "Nothing was read from your sheet."
            : `${lines.length === 1 ? "1 item" : `${lines.length} items`} counted, in your sheet's order.`}
        </p>
      </header>
      {groups.map((group, i) => (
        <section
          key={i}
          aria-label={group.section ?? "No heading"}
          className={section}
        >
          {group.section && <h2 className={overline}>{group.section}</h2>}
          <ul className="flex flex-col">
            {group.lines.map((line) => (
              <li
                key={line.id}
                className="flex items-baseline justify-between gap-3 border-b py-2 last:border-b-0"
              >
                <span className="flex flex-col">
                  <span className="font-medium">{line.name}</span>
                  <span className={smallCaption}>
                    {line.guideItemId === null
                      ? "Not in your order guide"
                      : line.unit}
                  </span>
                </span>
                <span className="text-lg font-semibold tabular-nums">
                  {line.quantity}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
