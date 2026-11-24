import { describe, expect, it } from "vitest";
import { accuracyRanges, nightAccuracy } from "./accuracy";

describe("nightAccuracy", () => {
  it("falls by the miss as a share of actual covers, either way", () => {
    expect(nightAccuracy(100, 100)).toBe(1);
    expect(nightAccuracy(90, 100)).toBeCloseTo(0.9);
    expect(nightAccuracy(110, 100)).toBeCloseTo(0.9);
  });

  it("floors at 0 and is null with no forecast or no covers", () => {
    expect(nightAccuracy(250, 100)).toBe(0);
    expect(nightAccuracy(40, 0)).toBeNull();
    expect(nightAccuracy(null, 100)).toBeNull();
  });
});

// A night on each of n days from start, every forecast 10% off.
function run(start: string, n: number) {
  return Array.from({ length: n }, (_, i) => {
    const day = new Date(`${start}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + i);
    return { date: day.toISOString().slice(0, 10), forecast: 90, actual: 100 };
  });
}

describe("accuracyRanges", () => {
  it("is null with no night to compare", () => {
    expect(accuracyRanges([])).toBeNull();
    expect(
      accuracyRanges([
        { date: "2026-11-02", forecast: 50, actual: 0 },
        { date: "2026-11-03", forecast: null, actual: 120 },
      ]),
    ).toBeNull();
  });

  it("keeps the last 7 nights, oldest first", () => {
    const ranges = accuracyRanges(run("2026-11-01", 10))!;
    expect(ranges.nights.bars.map((b) => b.start)).toEqual([
      "2026-11-04",
      "2026-11-05",
      "2026-11-06",
      "2026-11-07",
      "2026-11-08",
      "2026-11-09",
      "2026-11-10",
    ]);
    expect(ranges.nights.average).toBeCloseTo(0.9);
  });

  it("starts weeks on Monday", () => {
    // Sunday Nov 8 ends one week; Monday Nov 9 starts the next.
    const ranges = accuracyRanges([
      { date: "2026-11-08", forecast: 100, actual: 100 },
      { date: "2026-11-09", forecast: 50, actual: 100 },
      { date: "2026-11-15", forecast: 100, actual: 100 },
    ])!;
    expect(ranges.weeks.bars).toEqual([
      { start: "2026-11-02", accuracy: 1 },
      { start: "2026-11-09", accuracy: 0.75 },
    ]);
  });

  it("averages over the nights, so a fuller period weighs more", () => {
    const ranges = accuracyRanges([
      { date: "2026-10-31", forecast: 50, actual: 100 },
      { date: "2026-11-01", forecast: 100, actual: 100 },
      { date: "2026-11-02", forecast: 100, actual: 100 },
    ])!;
    expect(ranges.months.bars).toEqual([
      { start: "2026-10-01", accuracy: 0.5 },
      { start: "2026-11-01", accuracy: 1 },
    ]);
    expect(ranges.months.average).toBeCloseTo(2.5 / 3);
  });

  it("keeps the last 6 weeks and months with a night, skipping gaps", () => {
    const nights = [
      ...run("2026-01-05", 1),
      ...run("2026-03-02", 1),
      ...run("2026-05-04", 1),
      ...run("2026-06-01", 1),
      ...run("2026-07-06", 1),
      ...run("2026-08-03", 1),
      ...run("2026-09-07", 1),
    ];
    const ranges = accuracyRanges(nights)!;
    expect(ranges.weeks.bars.map((b) => b.start)).toEqual([
      "2026-03-02",
      "2026-05-04",
      "2026-06-01",
      "2026-07-06",
      "2026-08-03",
      "2026-09-07",
    ]);
    expect(ranges.months.bars.map((b) => b.start)).toEqual([
      "2026-03-01",
      "2026-05-01",
      "2026-06-01",
      "2026-07-01",
      "2026-08-01",
      "2026-09-01",
    ]);
    expect(ranges.allMonths).toBe(false);
    expect(accuracyRanges(nights.slice(1))!.allMonths).toBe(true);
  });
});
