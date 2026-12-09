import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { DownloadIcon, PlusIcon } from "lucide-react";
import { cn } from "cn";
import {
  NoRestaurant,
  Placeholder,
  bone,
  caption,
  items,
  outlineButton,
  overline,
  tapTarget,
} from "@/app/(tabs)/shared";
import { buttonVariants } from "@/components/ui/button";
import { db } from "@/db";
import { guideVendors } from "@/lib/order";
import { demoRestaurant } from "@/lib/tonight";
import { guideItems } from "./guide";
import { GuideList } from "./guide-list";

export default function OrderGuide() {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>Your items</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Order guide
        </h1>
      </header>
      <Suspense
        fallback={
          <>
            {/* Guide's count line, its Import and Add item buttons, then
                GuideList's search field and list. */}
            <div className="-mt-2 flex h-5 items-center">
              <div className={cn(bone, "h-3 w-36")} />
            </div>
            <div className="flex gap-2">
              <div className={cn(bone, "h-12 flex-1 rounded-xl")} />
              <div className={cn(bone, "h-12 flex-1 rounded-xl")} />
            </div>
            <div className={cn(bone, "h-14 rounded-xl")} />
            <Placeholder cards={[{ shape: "rows", className: "h-96" }]} />
          </>
        }
      >
        <Guide />
      </Suspense>
    </div>
  );
}

async function Guide() {
  // Keeps the database read out of the build's prerender, so it waits for a
  // request.
  await io();
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="see its order guide" />;

  const guide = await guideItems(db, place.id);
  const vendors = guideVendors(guide).length;

  return (
    <>
      <p className={cn(caption, "-mt-2")}>
        {items(guide.length)} · {vendors} {vendors === 1 ? "vendor" : "vendors"}
      </p>
      <div className="flex gap-2">
        <Link
          href="/order/guide/import"
          className={cn(outlineButton, "flex-1 gap-2")}
        >
          <DownloadIcon aria-hidden="true" className="size-[18px]" />
          Import
        </Link>
        <Link
          href="/order/guide/new"
          className={cn(
            buttonVariants(),
            tapTarget,
            "h-12 flex-1 gap-2 rounded-xl text-base font-semibold",
          )}
        >
          <PlusIcon aria-hidden="true" className="size-[18px] stroke-[2.5]" />
          Add item
        </Link>
      </div>
      <GuideList items={guide} />
    </>
  );
}
