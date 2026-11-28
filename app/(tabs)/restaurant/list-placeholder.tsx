import { cn } from "cn";
import { bone } from "@/app/(tabs)/shared";
import { list, listItem } from "./shared";

// `list` while Dishes or Recipes loads: its heading with + New, and rows of a
// name and its summary.
export function ListPlaceholder() {
  return (
    <div aria-hidden="true" className={list}>
      <div className="flex items-center justify-between pb-2 pl-3">
        <div className={cn(bone, "h-3 w-20")} />
        {/* Mirrors `resetButton`'s min-h-11, the height of NewItem's button. */}
        <div className="flex h-11 items-center">
          <div className={cn(bone, "h-5 w-14")} />
        </div>
      </div>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className={cn(listItem, "gap-1.5")}>
          <div className={cn(bone, "h-4 w-1/2")} />
          <div className={cn(bone, "h-3 w-3/4")} />
        </div>
      ))}
    </div>
  );
}
