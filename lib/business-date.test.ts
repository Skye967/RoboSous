import { describe, expect, it } from "vitest";
import { businessDate, isLocked } from "./business-date";

const PORTLAND = "America/Los_Angeles";

describe("businessDate", () => {
  it("keeps 3:59am in the day before", () => {
    // 3:59am PST on 2026-11-20.
    expect(businessDate(new Date("2026-11-20T11:59Z"), PORTLAND)).toBe(
      "2026-11-19",
    );
  });

  it("starts a new day at 4:00am", () => {
    // 4:00am PST on 2026-11-20.
    expect(businessDate(new Date("2026-11-20T12:00Z"), PORTLAND)).toBe(
      "2026-11-20",
    );
  });

  it("reads the local date, not UTC's", () => {
    // 11:40pm PST on 2026-03-07, already 2026-03-08 in UTC.
    expect(businessDate(new Date("2026-03-08T07:40Z"), PORTLAND)).toBe(
      "2026-03-07",
    );
  });

  it("starts a new day at 4:00am the night the clocks spring forward", () => {
    // 4:00am PDT on 2026-03-08, when 2am PST jumps to 3am PDT: 3 hours after
    // midnight PST.
    expect(businessDate(new Date("2026-03-08T11:00Z"), PORTLAND)).toBe(
      "2026-03-08",
    );
  });

  it("keeps 3:59am in the day before the night the clocks fall back", () => {
    // 3:59am PST on 2026-11-01, when 1am repeats: almost 5 hours after
    // midnight PDT.
    expect(businessDate(new Date("2026-11-01T11:59Z"), PORTLAND)).toBe(
      "2026-10-31",
    );
  });
});

describe("isLocked", () => {
  // 2:00am PST on 2026-11-20, still business day 2026-11-19.
  const now = new Date("2026-11-20T10:00Z");

  it("locks yesterday", () => {
    expect(isLocked("2026-11-18", now, PORTLAND)).toBe(true);
  });

  it("leaves today open", () => {
    expect(isLocked("2026-11-19", now, PORTLAND)).toBe(false);
  });

  it("leaves tomorrow open, even when it is already the calendar date", () => {
    expect(isLocked("2026-11-20", now, PORTLAND)).toBe(false);
  });
});
