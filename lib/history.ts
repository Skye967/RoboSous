// The order history's periods. Dates are yyyy-mm-dd business dates, worked
// on as UTC midnights so a day is always 24 hours, and yyyy-mm-dd strings
// compare in date order.

const DAY = 24 * 60 * 60 * 1000;

export function addDays(date: string, n: number): string {
  return new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
}

export type By = "week" | "month";

// The period holding at, an at after today read as today: a week is one of
// the 7-day blocks counted back from today, so it ends today or a whole
// number of weeks before; a month is the calendar month, running to its last
// day, which can be after today. back is how many weeks or months the
// period is before today's. earlier and later are an at in the period
// either side; later is undefined for the period holding today.
export function period(by: By, at: string, today: string) {
  const upTo = at < today ? at : today;
  let from: string, to: string, back: number, earlier: string, later: string;
  if (by === "week") {
    back = Math.floor((Date.parse(today) - Date.parse(upTo)) / DAY / 7);
    to = addDays(today, -7 * back);
    from = addDays(to, -6);
    earlier = addDays(to, -7);
    later = addDays(to, 7);
  } else {
    const [year, month] = upTo.split("-").map(Number);
    const [thisYear, thisMonth] = today.split("-").map(Number);
    back = thisYear * 12 + thisMonth - (year * 12 + month);
    const day = (m: number, d: number) =>
      new Date(Date.UTC(year, m - 1, d)).toISOString().slice(0, 10);
    from = day(month, 1);
    to = day(month + 1, 0);
    earlier = day(month - 1, 1);
    later = day(month + 1, 1);
  }
  return { from, to, back, earlier, later: to < today ? later : undefined };
}
