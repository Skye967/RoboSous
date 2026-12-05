import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "cn";
import { caption, overline, stickyFooter } from "@/app/(tabs)/shared";
import { Button, buttonVariants } from "@/components/ui/button";

// The count sheet's screens while it is read and after a page can't be read,
// shown by TakeInventory in place of its own.

function Header({ title, children }: { title: string; children: ReactNode }) {
  return (
    <header className="flex flex-col gap-1">
      <p className={cn(overline, "text-primary-text")}>Step 1 of 3</p>
      <h1 className="font-heading text-3xl font-semibold tracking-tight">
        {title}
      </h1>
      <p className={cn(caption, "pt-1")}>{children}</p>
    </header>
  );
}

// A page of the sheet as a sheet of paper on the table.
function Paper({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="px-2.5 py-1">
      <div
        role="img"
        aria-label={label}
        className="relative flex aspect-[4/5] -rotate-[1.2deg] items-center justify-center overflow-hidden rounded-[10px] border bg-card shadow-md"
      >
        {children}
      </div>
    </div>
  );
}

// Reading your sheet: the first page with a band passing down it until the
// read is done. One Server Action reads every page at once, so there's no
// progress to show page by page.
export function Reading({
  pages,
  children,
}: {
  pages: number;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col gap-[18px]">
      <Header title="Reading your sheet">
        Matching what you wrote to your order guide.
      </Header>
      <Paper label="Photo of your count sheet being read">
        {children}
        {/* Left above the photo when motion is reduced. */}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 -top-14 h-14 border-b-2 border-primary bg-linear-to-b from-transparent via-primary/15 to-transparent motion-safe:animate-sweep"
        />
      </Paper>
      <div className="flex flex-col gap-2 pt-1.5">
        <p role="status" className="text-lg leading-6 font-semibold">
          {pages === 1 ? "Reading your page" : `Reading ${pages} pages`}
        </p>
        <div
          role="progressbar"
          aria-label="Reading your sheet"
          className="h-2 animate-shimmer rounded-full bg-linear-to-r from-muted via-primary/40 to-muted bg-size-[200%_100%] motion-reduce:animate-none motion-reduce:bg-muted motion-reduce:bg-none"
        />
        <p className={caption}>Usually takes about 20 seconds.</p>
      </div>
    </div>
  );
}

// "2", "2 and 3", "2, 3 and 4".
function listed(pages: number[]) {
  const last = pages.at(-1);
  return pages.length === 1
    ? `${last}`
    : `${pages.slice(0, -1).join(", ")} and ${last}`;
}

// Couldn't read a page: the first such page as it was taken, with Retake
// photo back to Take inventory, or Continue anyway to review what was read.
export function CouldntRead({
  unreadable,
  pages,
  lines,
  pdf,
  onRetake,
  children,
}: {
  unreadable: number[];
  pages: number;
  lines: number;
  // The first unreadable page is an uploaded PDF, replaced by a file rather
  // than a photo.
  pdf: boolean;
  onRetake: () => void;
  children: ReactNode;
}) {
  const read = Array.from({ length: pages }, (_, i) => i + 1).filter(
    (n) => !unreadable.includes(n),
  );
  const items = lines === 1 ? "1 item" : `${lines} items`;
  return (
    <>
      <div className="flex flex-col gap-[18px]">
        <Header
          title={`Couldn't read ${unreadable.length === 1 ? "page" : "pages"} ${listed(unreadable)}`}
        >
          {unreadable.length === 1 ? "It" : "They"} may be blurry or cut off.
          {read.length === 1 && ` Page ${read[0]} was read fine: ${items}.`}
          {read.length > 1 && ` The other pages were read fine: ${items}.`}
        </Header>
        <Paper label={`Photo of count sheet page ${unreadable[0]}`}>
          {children}
        </Paper>
        <p className={cn(caption, "text-sm leading-[19px]")}>
          {pdf
            ? "Check the file opens, is clear and has every page."
            : "Lay the page flat in good light, with the whole sheet in the frame."}{" "}
          Or continue and add the missing items yourself.
        </p>
      </div>
      <div className={cn(stickyFooter, "flex flex-col gap-2.5")}>
        <Button size="cta" onClick={onRetake}>
          {pdf ? "Upload a file" : "Retake photo"}
        </Button>
        <Link
          href="/order/count/review"
          className={cn(
            buttonVariants({ variant: "outline", size: "cta" }),
            "border-[1.5px] bg-card text-primary-text hover:text-primary-text-strong",
          )}
        >
          Continue anyway
        </Link>
      </div>
    </>
  );
}
