// The order tool's business day ends at 4am restaurant time, a constant with
// no setting: a count at 11:40pm or an edit at 12:15am belongs to that day.
const CUTOFF_HOUR = 4;

// The business date (yyyy-mm-dd) at now in timeZone. It reads the wall-clock
// hour rather than subtracting 4 hours from now, because a daylight-saving
// night is 23 or 25 hours long and the subtraction lands on the wrong date
// around it. An unknown zone throws.
export function businessDate(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    hourCycle: "h23",
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const back = part("hour") < CUTOFF_HOUR ? 1 : 0;
  // A UTC midnight, so toISOString() reads the calendar date.
  return new Date(Date.UTC(part("year"), part("month") - 1, part("day") - back))
    .toISOString()
    .slice(0, 10);
}

// A day is locked, read-only history, once its business date has passed.
// yyyy-mm-dd strings compare in date order.
export function isLocked(date: string, now: Date, timeZone: string): boolean {
  return date < businessDate(now, timeZone);
}
