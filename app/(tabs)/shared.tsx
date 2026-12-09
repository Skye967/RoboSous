import { CheckIcon, MinusIcon, PlusIcon } from "lucide-react";
import { cn } from "cn";
import { buttonVariants } from "@/components/ui/button";
import type { containerEnum } from "@/db/schema";
import { TIME_ZONE } from "@/lib/time-zone";

// Classes, labels and pieces shared by the prep Today, Adjust, Count and Prep
// screens and Restaurant's Sales, Dishes, Recipes and Settings. The order
// tool's screens (app/order) import many of them too, so a change here shows
// there as well.

export const card = "flex flex-col rounded-2xl border bg-card p-5 shadow-sm";
// A card holding one thing to edit, as on Adjust and Count.
export const section = cn(card, "gap-2.5 px-4 py-3.5");
export const overline =
  "text-[13px] leading-4 font-semibold tracking-[.08em] text-muted-foreground uppercase";
export const caption =
  "text-[15px] leading-5 font-medium text-muted-foreground tabular-nums";
export const smallCaption = cn(caption, "text-[13px] leading-[18px]");
// A small rounded label, given its colors where used, as Prep's states and
// Sales' Edited.
export const chip = cn(caption, "rounded-full px-3 py-1");
// A chip marking a number the chef changed, as on Prep and Sales.
export const editedChip = cn(chip, "bg-primary-tint text-primary-text-strong");
// A chip marking a result, as Prep's done count and Sales' night accuracy.
export const sageChip = cn(chip, "bg-sage-tint text-sage-text");
// A chip marking something not matched yet, as Sales' and Dishes' POS names.
export const specialChip = cn(chip, "bg-special-tint text-special-text");
// Prep's and Restaurant's Special tag.
export const specialTag =
  "rounded-full bg-special-tint px-2.5 py-0.5 text-[13px] leading-[18px] font-semibold text-special-text";
// Grows a control's tap area to at least 56px each way without changing how it
// looks: an ::after centered on it, inset outward only along an axis under
// 56px. Two need 56px center to center, or their overlays overlap and the later
// one takes the taps between them; an overlay also sits above any unpositioned
// neighbor it reaches, which loses those taps; an overflow-hidden ancestor clips
// it.
export const tapTarget =
  "relative after:absolute after:inset-[min(0px,calc(50%_-_1.75rem))]";
// buttonVariants' outline button at the screens' 48px height, with
// tapTarget, as Today's Adjust tonight, Prep's Done, the order guide's
// Import and FilePicker.
export const outlineButton = cn(
  buttonVariants({ variant: "outline" }),
  tapTarget,
  "h-12 rounded-xl border-[1.5px] bg-card text-base font-semibold",
);
// A radio drawn as a tile, its input sr-only inside the label, as Adjust's
// conditions and Sales' accuracy ranges.
export const choice = cn(
  tapTarget,
  "flex min-h-12 cursor-pointer items-center justify-center rounded-xl border-[1.5px] bg-card text-[15px] font-semibold has-checked:border-2 has-checked:border-primary has-checked:bg-primary-tint has-checked:text-primary-text-strong has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
);
// A pill sized to its label, so a row of them wraps (`pillRow`; the vendors
// of History and the past day scroll in one row instead): a radio, as the order
// guide's vendors and units and Import's columns; a button, as Dishes'
// recipes to add and CountForm's and QuantityControl's partials
// (app/order/count/review/quantity.tsx); or a link, as RestaurantLinks
// (app/(tabs)/restaurant/restaurant-links.tsx) and VendorPills, the vendors
// of History and the past day (app/order/history/links.tsx). A button or link
// takes focus itself, so it needs its own ring; a radio's shows through
// `choice`'s has-focus-visible:. RestaurantLinks, VendorPills and both
// partials mark the chosen one
// with a copy of `choice`'s has-checked: classes, on aria-current and
// aria-pressed; change them together.
export const pill = cn(
  choice,
  "min-h-11 min-w-14 rounded-full px-3.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
);
// A wrapping row of `pill`s, 44px tall and at least 56px wide. The 6px
// between pills and the 12px between lines put any two 56px or more center
// to center, so their tapTarget overlays don't overlap.
export const pillRow = "flex flex-wrap gap-x-1.5 gap-y-3";
// A band's head in a list card, its name on the left and how many items it
// holds on the right, as the order list's vendors, Review inventory's sheet
// headings, the order guide's vendors and the past day's.
export const bandHead =
  "flex items-center justify-between gap-3 bg-muted px-4 py-2.5";
// A failed save's message, read out when it appears through role="alert".
export const errorText = cn(caption, "text-primary-text-strong");
// A text field, as Prep's note and Restaurant's text fields.
export const textInput =
  "min-h-14 w-full rounded-xl border-[1.5px] bg-card px-3.5 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50";
// The app's number beside a chef's edit, and the control that goes back to
// it, as on Adjust and Prep.
export const appLine = cn(caption, "text-right whitespace-pre-line");
export const resetButton = cn(
  tapTarget,
  "min-h-11 rounded-md text-[15px] font-semibold text-primary-text outline-none hover:text-primary-text-strong focus-visible:ring-3 focus-visible:ring-ring/50",
);
// The bar at the bottom of a screen holding its main button, or Reading your
// sheet's progress (app/order/count/read-sheet.tsx). It
// sticks just above the tab bar: the bottom offset is TabBar's height
// (components/tab-bar.tsx: pt-2, min-h-14 links, its pb), and -mb-4 cancels
// the tabs layout's pb-4 so it rests in the same place at the end of the list.
export const stickyFooter =
  "print:hidden sticky bottom-[calc(4rem_+_max(1.5rem,env(safe-area-inset-bottom)))] -mx-4 mt-auto -mb-4 bg-background px-4 pt-3 pb-4";

export const CONDITIONS = {
  clear: "Clear",
  cloudy: "Cloudy",
  rain: "Rain",
  storm: "Storm",
} as const;

// What cooks call each container, for one and for several.
export const CONTAINERS: Record<
  (typeof containerEnum.enumValues)[number],
  { one: string; many: string }
> = {
  sixth_pan_2_5in: { one: '⅙ pan 2½"', many: '⅙ pans 2½"' },
  sixth_pan_4in: { one: '⅙ pan 4"', many: '⅙ pans 4"' },
  sixth_pan_6in: { one: '⅙ pan 6"', many: '⅙ pans 6"' },
  third_pan_2_5in: { one: '⅓ pan 2½"', many: '⅓ pans 2½"' },
  third_pan_4in: { one: '⅓ pan 4"', many: '⅓ pans 4"' },
  third_pan_6in: { one: '⅓ pan 6"', many: '⅓ pans 6"' },
  half_pan_2_5in: { one: '½ pan 2½"', many: '½ pans 2½"' },
  half_pan_4in: { one: '½ pan 4"', many: '½ pans 4"' },
  half_pan_6in: { one: '½ pan 6"', many: '½ pans 6"' },
  full_pan_2_5in: { one: 'full pan 2½"', many: 'full pans 2½"' },
  full_pan_4in: { one: 'full pan 4"', many: 'full pans 4"' },
  full_pan_6in: { one: 'full pan 6"', many: 'full pans 6"' },
  pint_deli: { one: "pint deli", many: "pint delis" },
  quart_deli: { one: "qt deli", many: "qt delis" },
  cambro_2qt: { one: "2 qt Cambro", many: "2 qt Cambros" },
  cambro_4qt: { one: "4 qt Cambro", many: "4 qt Cambros" },
  cambro_6qt: { one: "6 qt Cambro", many: "6 qt Cambros" },
  cambro_8qt: { one: "8 qt Cambro", many: "8 qt Cambros" },
  cambro_12qt: { one: "12 qt Cambro", many: "12 qt Cambros" },
  cambro_22qt: { one: "22 qt Cambro", many: "22 qt Cambros" },
  squeeze_bottle: { one: "squeeze bottle", many: "squeeze bottles" },
  each: { one: "portion", many: "portions" },
};

const FRACTIONS = ["", "¼", "½", "¾"];

// An amount to the nearest quarter, as cooks write it: "2¼", "¾", "0".
export function quarters(n: number) {
  const q = Math.round(n * 4);
  const whole = Math.floor(q / 4);
  const part = FRACTIONS[q % 4];
  return whole === 0 && part ? part : `${whole}${part}`;
}

// A count as written: to the quarter as cooks write it ("1½"), or, read off
// the sheet as something else, as it was read, never rounded to a number the
// chef didn't write.
export function shownQuantity(n: number) {
  return Number.isInteger(n * 4) ? quarters(n) : String(n);
}

// The container's name for an amount of it, as shown to the nearest quarter:
// one or less reads singular, as in "½ qt deli", and 0 plural.
export function containerName(
  n: number,
  container: (typeof containerEnum.enumValues)[number],
) {
  const { one, many } = CONTAINERS[container];
  const shown = Math.round(n * 4) / 4;
  return shown > 0 && shown <= 1 ? one : many;
}

// An amount in a container, "2¼ qt delis".
export function inContainer(
  n: number,
  container: (typeof containerEnum.enumValues)[number],
) {
  return `${quarters(n)} ${containerName(n, container)}`;
}

// errors with the message for id set, or removed when message is null; the
// same map when clearing a message that isn't set, so React skips the render.
export function withError<K>(
  errors: Map<K, string>,
  id: K,
  message: string | null,
) {
  if (message === null && !errors.has(id)) return errors;
  const next = new Map(errors);
  if (message === null) next.delete(id);
  else next.set(id, message);
  return next;
}

// The Navigation API's navigation object, which TypeScript's DOM types don't
// include yet; its history entries they do. Its entries are this origin's, so
// the one before the current entry is the page this one was opened from, when
// there is one.
type Navigation = {
  currentEntry: NavigationHistoryEntry | null;
  entries(): NavigationHistoryEntry[];
};

// After a save, steps back to the screen at path that opened this one, as
// Adjust does to Today, so history doesn't hold that screen twice. Otherwise
// this screen is replaced with path: when it wasn't opened from there, when
// that entry is from an earlier page load (the browser may show it as it was
// before the save), or where the browser has no Navigation API. Called from
// client components.
export function backTo(
  router: { back(): void; replace(href: string): void },
  path: string,
) {
  const navigation = (window as { navigation?: Navigation }).navigation;
  const index = navigation?.currentEntry?.index ?? 0;
  const previous = navigation?.entries()[index - 1];
  if (
    previous?.sameDocument &&
    previous.url &&
    new URL(previous.url).pathname === path
  ) {
    router.back();
  } else {
    router.replace(path);
  }
}

// Part of a yyyy-mm-dd date, such as its weekday. The date is a calendar day,
// so it is formatted in UTC, where yyyy-mm-dd parses to that day's midnight.
export function formatDay(date: string, options: Intl.DateTimeFormatOptions) {
  return new Date(date).toLocaleDateString("en-US", {
    timeZone: "UTC",
    ...options,
  });
}

// "Tue, Nov 17".
export const shortDay = (date: string) =>
  formatDay(date, { weekday: "short", month: "short", day: "numeric" });
// "Tuesday, Nov 17".
export const longDay = (date: string) =>
  formatDay(date, { weekday: "long", month: "short", day: "numeric" });

// "1 item" or "12 items".
export const items = (n: number) => (n === 1 ? "1 item" : `${n} items`);

// "9:40am", in the restaurant's time zone. The space before AM may be a
// narrow no-break one, so any whitespace is removed.
export function clockTime(date: Date) {
  return date
    .toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      timeZone: TIME_ZONE,
    })
    .replace(/\s/g, "")
    .toLowerCase();
}

// A filled sage check when done, else an empty ring; the step or line it
// marks says which in words.
export function DoneMark({ done }: { done: boolean }) {
  return done ? (
    <span className="flex size-8 items-center justify-center rounded-full bg-sage">
      <CheckIcon aria-hidden="true" className="size-5 stroke-3 text-card" />
    </span>
  ) : (
    <span className="size-8 rounded-full border-2 border-muted-foreground" />
  );
}

// A Stepper with a Jump either side, as Adjust's reservations and Settings'
// seats. It is 284px wide, more than Adjust's card holds below 350px and
// Settings' below 358px, so below 360px the Stepper takes a line of its own
// over the Jumps.
export function JumpStepper({
  fewer,
  more,
  children,
}: {
  fewer: React.ReactNode;
  more: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-1.5 max-[359px]:flex-wrap max-[359px]:justify-center max-[359px]:gap-x-3 max-[359px]:gap-y-2">
      {fewer}
      <div className="flex justify-center max-[359px]:order-first max-[359px]:basis-full">
        {children}
      </div>
      {more}
    </div>
  );
}

// Steps a count by 10 beside its Stepper, for numbers like bookings that run
// into the hundreds. Leaving it disabled is how a jump stops at 0 or a cap.
export function Jump({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        tapTarget,
        "h-11 min-w-11 rounded-xl border-[1.5px] bg-card px-2 text-[15px] font-semibold tabular-nums outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50",
      )}
    >
      {children}
    </button>
  );
}

// Open-Meteo's data is CC BY 4.0, so every screen showing its weather credits
// it.
export function WeatherCredit() {
  return (
    <p className="text-[13px] text-muted-foreground">
      Weather data by{" "}
      <a
        href="https://open-meteo.com/"
        className="text-primary-text underline-offset-4 hover:text-primary-text-strong hover:underline"
      >
        Open-Meteo.com
      </a>
    </p>
  );
}

// What a screen shows before the demo bistro is loaded.
export function NoRestaurant({ to = "see tonight" }: { to?: string }) {
  return (
    <p className={caption}>No restaurant yet. Load the demo bistro to {to}.</p>
  );
}

// A button that opens the file picker for the types in accept, as Sales'
// Import CSV and the order guide's Import. The input is sr-only rather than
// hidden, so it stays reachable by keyboard; the label shows its focus.
// Disabled, it stays focusable, so focus isn't dropped while a file it gave
// is read, but won't open the picker. It is rendered from client components,
// which pass onFile.
export function FilePicker({
  label,
  accept,
  disabled = false,
  onFile,
}: {
  label: string;
  accept: string;
  disabled?: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <label
      className={cn(
        outlineButton,
        "cursor-pointer px-4 has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
        disabled && "pointer-events-none opacity-50",
      )}
    >
      {label}
      <input
        type="file"
        accept={accept}
        aria-disabled={disabled}
        className="sr-only"
        onClick={(event) => {
          if (disabled) event.preventDefault();
        }}
        onChange={(event) => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          // Cleared so picking the same file again still fires change.
          input.value = "";
          if (file && !disabled) onFile(file);
        }}
      />
    </label>
  );
}

// A grey bar standing in for text while it loads, sized where used. `border`,
// not `muted`, so it shows on the page's background as well as on a card.
// With reduced motion it is a flat bar.
export const bone =
  "animate-shimmer rounded-full bg-border bg-linear-to-r from-border via-muted to-border bg-size-[200%_100%] motion-reduce:animate-none motion-reduce:bg-none";
// A bar for the date line above a screen's title, in the overline's 16px.
export const dateBar = cn(bone, "block h-4 w-44");

type Shape = "lines" | "rows" | "stat";

// Skeleton cards standing in while a screen loads, one per card the screen
// shows, a string for a lines card. className holds the card's height, close
// to the loaded card's, and any padding it has in place of `card`'s.
//
// A card too short for all its bars would cut the last one to a sliver. The
// bars wrap into a second column instead, pushed a full width over and
// clipped, so a bar that doesn't fit is left out whole. That needs the card's
// fixed height: with only a min-h-*, the card grows to fit every bar.
export function Placeholder({
  cards,
}: {
  cards: readonly (string | { shape: Shape; className: string })[];
}) {
  return cards.map((c, i) => {
    const { shape, className } =
      typeof c === "string" ? { shape: "lines" as const, className: c } : c;
    return (
      <div key={i} aria-hidden="true" className={cn(card, className)}>
        <div className="flex min-h-0 flex-1 flex-col flex-wrap gap-x-[100%] gap-y-3 overflow-hidden">
          <div className={cn(bone, "h-3 w-1/3")} />
          {SHAPES[shape]}
        </div>
      </div>
    );
  });
}

const SHAPES: Record<Shape, React.ReactNode> = {
  lines: ["w-full", "w-5/6", "w-2/3"].map((width) => (
    <div key={width} className={cn(bone, "h-4", width)} />
  )),
  rows: [0, 1, 2, 3, 4, 5].map((i) => (
    <div
      key={i}
      className="flex w-full items-center justify-between gap-3 py-2"
    >
      <div className={cn(bone, "h-4 w-2/5")} />
      <div className={cn(bone, "h-9 w-24 rounded-xl")} />
    </div>
  )),
  stat: (
    <>
      <div className={cn(bone, "h-10 w-1/2 rounded-xl")} />
      <div className={cn(bone, "h-3 w-3/4")} />
    </>
  ),
};

// The value with − and + either side. Leaving out onFewer or onMore is how
// counts stop at 0 and at a cap. spoken, when set, is announced in place of the
// shown value. Its buttons need handlers to do anything, so it is rendered from
// client components.
export function Stepper({
  value,
  unit = "",
  spoken,
  fewer,
  more,
  onFewer,
  onMore,
}: {
  value: number | string | null;
  unit?: string;
  spoken?: string;
  fewer: string;
  more: string;
  onFewer?: () => void;
  onMore?: () => void;
}) {
  const round =
    "flex size-14 shrink-0 items-center justify-center rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-label={fewer}
        disabled={!onFewer}
        onClick={onFewer}
        className={cn(round, "bg-muted")}
      >
        <MinusIcon aria-hidden="true" className="size-6 stroke-[2.5]" />
      </button>
      <span
        aria-live="polite"
        className="min-w-16 text-center text-[26px] leading-[30px] font-bold tracking-tight tabular-nums"
      >
        <span aria-hidden={spoken !== undefined || undefined}>
          {value === null ? "—" : `${value}${unit}`}
        </span>
        {spoken !== undefined && <span className="sr-only">{spoken}</span>}
      </span>
      <button
        type="button"
        aria-label={more}
        disabled={!onMore}
        onClick={onMore}
        className={cn(round, "bg-primary-tint")}
      >
        <PlusIcon
          aria-hidden="true"
          className="size-6 stroke-[2.5] text-primary"
        />
      </button>
    </div>
  );
}
