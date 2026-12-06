import { Suspense } from "react";
import { cn } from "cn";
import { getTonight } from "@/lib/tonight";
import { NoRestaurant, Placeholder, overline } from "../shared";
import { CountForm } from "./count-form";

export default function Count() {
  return (
    <div className="flex flex-1 flex-col gap-2.5">
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>Step 2 of 3</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          On-hand count
        </h1>
      </header>
      <Suspense fallback={<Placeholder cards={["h-48", "h-46", "h-44"]} />}>
        <Counts />
      </Suspense>
    </div>
  );
}

async function Counts() {
  const tonight = await getTonight();
  if (!tonight) return <NoRestaurant />;

  // Keyed on the date and the restaurant's createdAt, so a page kept from an
  // earlier night, or from before a reset, starts afresh.
  return (
    <CountForm
      key={`${tonight.createdAt.toISOString()} ${tonight.date}`}
      date={tonight.date}
      recipes={tonight.recipes}
      built={tonight.prepListId !== null}
    />
  );
}
