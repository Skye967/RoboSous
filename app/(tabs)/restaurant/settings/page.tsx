import { Suspense } from "react";
import { io } from "next/cache";
import { cn } from "cn";
import { NoRestaurant, Placeholder, overline } from "@/app/(tabs)/shared";
import { demoRestaurant } from "@/lib/tonight";
import { pane } from "../shared";
import { RestaurantForm } from "./restaurant-form";

export default function RestaurantSettings() {
  return (
    <div className={pane}>
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>Settings</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Restaurant settings
        </h1>
      </header>
      <Suspense fallback={<Placeholder cards={["h-48", "h-24"]} />}>
        <Settings />
      </Suspense>
    </div>
  );
}

async function Settings() {
  // Keeps the database read out of the build's prerender, so it waits for a
  // request.
  await io();
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="set it up" />;
  return (
    <RestaurantForm name={place.name} zip={place.zip} seats={place.seats} />
  );
}
