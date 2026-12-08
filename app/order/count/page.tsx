import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { NoRestaurant, Placeholder } from "@/app/(tabs)/shared";
import { db } from "@/db";
import { businessDate } from "@/lib/business-date";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { dayCount, dayHasLines } from "./count";
import { TakeInventory } from "./take-inventory";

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
  const [[count], hasLines] = await Promise.all([
    dayCount(db, place.id, date),
    dayHasLines(place.id, date),
  ]);
  // A submitted count's pages can't change, so Count opens its review. Under
  // Suspense, a hard load gets the redirect as a meta tag in the stream and
  // a navigation gets it on the client.
  if (count?.status === "submitted") redirect("/order/count/review");
  // Keyed by the day, so a new business day starts the screen afresh: a
  // read's result, or a page that didn't upload, is the day before's. Keyed
  // by the restaurant's createdAt too, as those belong to a count a reset
  // cleared.
  return (
    <TakeInventory
      key={`${place.createdAt.toISOString()} ${date}`}
      date={date}
      photos={count?.photos ?? []}
      read={count?.readPhotos ?? []}
      hasLines={hasLines}
    />
  );
}
