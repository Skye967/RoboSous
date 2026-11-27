import { Suspense } from "react";
import Link from "next/link";
import { io } from "next/cache";
import { ChevronLeftIcon } from "lucide-react";
import { cn } from "cn";
import { NoRestaurant, Placeholder, resetButton } from "@/app/(tabs)/shared";
import { db } from "@/db";
import { demoRestaurant } from "@/lib/tonight";
import { guideItems } from "../guide";
import { ImportFlow } from "./import-flow";

export default function ImportGuide() {
  return (
    <div className="flex flex-1 flex-col gap-3">
      <Link
        href="/order/guide"
        className={cn(resetButton, "-mt-2 flex items-center gap-1 self-start")}
      >
        <ChevronLeftIcon
          aria-hidden="true"
          className="size-[18px] stroke-[2.5]"
        />
        Cancel
      </Link>
      <Suspense fallback={<Placeholder cards={["h-24", "h-32"]} />}>
        <Loaded />
      </Suspense>
    </div>
  );
}

async function Loaded() {
  // Keeps the database read out of the build's prerender, so it waits for a
  // request.
  await io();
  const place = await demoRestaurant();
  if (!place) return <NoRestaurant to="import its order guide" />;
  const guide = await guideItems(db, place.id);
  return <ImportFlow guide={guide} />;
}
