import { Suspense } from "react";
import { io } from "next/cache";
import { redirect } from "next/navigation";
import { NoRestaurant, Placeholder } from "@/app/(tabs)/shared";
import { db } from "@/db";
import { businessDate } from "@/lib/business-date";
import { unreadPages } from "@/lib/order";
import { TIME_ZONE } from "@/lib/time-zone";
import { demoRestaurant } from "@/lib/tonight";
import { guideItems } from "../../guide/guide";
import { dayCount, dayLines } from "../count";
import { Review } from "./review";

export default function ReviewPage() {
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
  const date = businessDate(new Date(), TIME_ZONE);
  const [[count], lines, guide] = await Promise.all([
    dayCount(db, place.id, date),
    dayLines(place.id, date),
    guideItems(db, place.id),
  ]);
  // Count offers the review only once a page is read or the count has lines
  // (TakeInventory's Review inventory link; change them together); before
  // that, an item added here would have a later read summed onto it.
  if (
    count?.status !== "submitted" &&
    !count?.readPhotos.length &&
    lines.length === 0
  ) {
    redirect("/order/count");
  }
  // Keyed as Count's TakeInventory is, so a new business day, or a count a
  // reset cleared, starts the screen afresh.
  return (
    <Review
      key={`${place.createdAt.toISOString()} ${date}`}
      date={date}
      submitted={count?.status === "submitted"}
      photos={count?.photos ?? []}
      unread={count ? unreadPages(count.photos, count.readPhotos).length : 0}
      lines={lines}
      guide={guide}
    />
  );
}
