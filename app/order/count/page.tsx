import { Suspense } from "react";
import { io } from "next/cache";
import { NoRestaurant, Placeholder } from "@/app/(tabs)/shared";
import { businessDate } from "@/lib/business-date";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { dayPhotos } from "./count";
import { TakeInventory } from "./take-inventory";

// Also the time limit of the page's Server Actions, so readSheet can wait on
// the model; a read that runs past it fails and the chef sees Try again.
// Change it with the client's options in read.ts.
export const maxDuration = 300;

export default function Count() {
  return (
    <Suspense fallback={<Placeholder cards={["h-22", "h-24", "h-48"]} />}>
      <Loaded />
    </Suspense>
  );
}

async function Loaded() {
  // Keeps the clock and the database out of the build's prerender, so they
  // wait for a request.
  await io();
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="take inventory" />;
  const date = businessDate(new Date(), TIME_ZONE);
  const photos = await dayPhotos(place.id, date);
  // Keyed by the day, so a new business day starts the screen afresh: a
  // read's result, or a page that didn't upload, is the day before's. Keyed
  // by the restaurant's createdAt too, as those belong to a count a reset
  // cleared.
  return (
    <TakeInventory
      key={`${place.createdAt.toISOString()} ${date}`}
      date={date}
      photos={photos}
    />
  );
}
