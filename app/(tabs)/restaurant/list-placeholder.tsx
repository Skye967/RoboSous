import { cn } from "cn";
import { bone } from "@/app/(tabs)/shared";
import { list } from "./shared";

// `ItemList`'s closed bar while Dishes or Recipes loads: the label, the
// picked name and its chevron, and + New in a box of `resetButton`'s
// min-h-11, in a row of the bar's min-h-14. A list with nothing made yet
// loads to + New alone, which the fallback can't know ahead of time.
export function ListPlaceholder() {
  return (
    <div aria-hidden="true" className={list}>
      <div className="flex h-14 items-center gap-2 pl-3">
        <div className={cn(bone, "h-3 w-16")} />
        <div className={cn(bone, "h-4 w-32")} />
        <div className={cn(bone, "size-[18px]")} />
        <div className="ml-auto flex h-11 items-center px-1">
          <div className={cn(bone, "h-5 w-14")} />
        </div>
      </div>
    </div>
  );
}
