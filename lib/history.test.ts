import { describe, expect, it } from "vitest";
import { addDays, period } from "./history";

describe("addDays", () => {
  it("crosses months and years", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01");
    expect(addDays("2027-01-03", -7)).toBe("2026-12-27");
  });
});

describe("period", () => {
  const today = "2026-11-19";

  it("shows the 7 days ending today", () => {
    expect(period("week", today, today)).toEqual({
      from: "2026-11-13",
      to: today,
      back: 0,
      earlier: "2026-11-12",
      later: undefined,
    });
  });

  it("shows the week of today's 7-day blocks that holds at", () => {
    expect(period("week", "2026-11-15", today)).toMatchObject({
      from: "2026-11-13",
      to: today,
      later: undefined,
    });
    expect(period("week", "2026-11-10", today)).toMatchObject({
      from: "2026-11-06",
      to: "2026-11-12",
      back: 1,
      later: today,
    });
  });

  it("spans two months in a week", () => {
    const week = period("week", "2026-11-05", today);
    expect(week.from).toBe("2026-10-30");
    expect(week.later).toBe("2026-11-12");
    expect(week.back).toBe(2);
  });

  it("shows a calendar month, with today's month ending at its last day", () => {
    expect(period("month", today, today)).toEqual({
      from: "2026-11-01",
      to: "2026-11-30",
      back: 0,
      earlier: "2026-10-01",
      later: undefined,
    });
  });

  it("wraps the year between December and January", () => {
    const january = period("month", "2027-01-15", "2027-02-10");
    expect(january.from).toBe("2027-01-01");
    expect(january.to).toBe("2027-01-31");
    expect(january.earlier).toBe("2026-12-01");
    expect(january.later).toBe("2027-02-01");
    expect(period("month", "2026-11-15", "2027-02-10").back).toBe(3);
  });

  it("reads an at after today as today", () => {
    expect(period("week", "2026-12-25", today).to).toBe(today);
    expect(period("month", "2027-03-02", today)).toMatchObject({
      from: "2026-11-01",
      back: 0,
    });
  });
});
