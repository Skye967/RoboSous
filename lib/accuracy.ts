// How close a night's saved forecast came to its recorded covers: 1 at a
// perfect forecast, falling by the miss as a share of actual covers, floored
// at 0. Null with no forecast, or no covers to miss by.
export function nightAccuracy(
  forecast: number | null,
  actual: number,
): number | null {
  if (forecast === null || actual === 0) return null;
  return Math.max(0, 1 - Math.abs(forecast - actual) / actual);
}

export type Kind = "nights" | "weeks" | "months";
// start is the first day of the bar's period, from periodStart.
export type Bar = { start: string; accuracy: number };
export type Range = { bars: Bar[]; average: number };
// allMonths says whether the months shown hold every night compared.
export type AccuracyRanges = Record<Kind, Range> & { allMonths: boolean };

// The first day of the period a yyyy-mm-dd night falls in: the night itself,
// its week's Monday (worked out in UTC, where the date parses to that day's
// midnight), or its month's first.
export const periodStart: Record<Kind, (date: string) => string> = {
  nights: (date) => date,
  weeks: (date) => {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().slice(0, 10);
  },
  months: (date) => `${date.slice(0, 7)}-01`,
};

const BARS: Record<Kind, number> = { nights: 7, weeks: 6, months: 6 };

// The last BARS[kind] periods that hold a night, oldest first. Each bar is
// the mean accuracy of its nights and the average the mean over all of them,
// so a period with more nights weighs more. A period with no night is
// skipped rather than shown empty, so after a gap the bars span more than
// BARS[kind].
function bucket(nights: { date: string; accuracy: number }[], kind: Kind) {
  const periods = new Map<string, number[]>();
  for (const n of nights) {
    const key = periodStart[kind](n.date);
    const values = periods.get(key);
    if (values) values.push(n.accuracy);
    else periods.set(key, [n.accuracy]);
  }
  const kept = [...periods].slice(-BARS[kind]);
  const mean = (values: number[]) =>
    values.reduce((sum, v) => sum + v, 0) / values.length;
  return {
    bars: kept.map(([start, values]) => ({ start, accuracy: mean(values) })),
    average: mean(kept.flatMap(([, values]) => values)),
  };
}

// The chart's three ranges from recorded nights in date order, ending with
// the last one passed; a night counts when it has a forecast and covers.
// Null when none does.
export function accuracyRanges(
  nights: { date: string; forecast: number | null; actual: number }[],
): AccuracyRanges | null {
  const scored = nights.flatMap(({ date, forecast, actual }) => {
    const accuracy = nightAccuracy(forecast, actual);
    return accuracy === null ? [] : [{ date, accuracy }];
  });
  if (scored.length === 0) return null;
  const months = bucket(scored, "months");
  return {
    nights: bucket(scored, "nights"),
    weeks: bucket(scored, "weeks"),
    months,
    allMonths: months.bars[0].start <= scored[0].date,
  };
}
