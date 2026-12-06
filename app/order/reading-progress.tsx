import { type ReactNode, useId } from "react";
import { caption } from "@/app/(tabs)/shared";

// What's being read, a bar shimmering while it is, and how long it usually
// takes: under Reading your sheet (count/read-sheet.tsx) and on the order
// guide's Import while a PDF or photo is read. A Server Action reads the file
// in one go, so there's no progress to measure.
export function ReadingProgress({
  status,
  children,
}: {
  status: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2 pt-1.5">
      <p id={id} role="status" className="text-lg leading-6 font-semibold">
        {status}
      </p>
      <div
        role="progressbar"
        aria-labelledby={id}
        className="h-2 animate-shimmer rounded-full bg-linear-to-r from-muted via-primary/40 to-muted bg-size-[200%_100%] motion-reduce:animate-none motion-reduce:bg-muted motion-reduce:bg-none"
      />
      <p className={caption}>{children}</p>
    </div>
  );
}
