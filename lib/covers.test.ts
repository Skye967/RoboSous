import { describe, expect, it } from "vitest";
import {
  BAD_WEATHER_WALK_INS,
  forecastCovers,
  savedCovers,
  SHOW_RATE,
  showRate,
  walkInAverage,
} from "./covers";

describe("showRate", () => {
  it("counts only nights with both booked and reservations", () => {
    expect(
      showRate([
        { booked: 100, reservations: 90 },
        { booked: 50, reservations: 48 },
        { booked: null, reservations: 70 },
        { booked: 80, reservations: null },
      ]),
    ).toBe(138 / 150);
  });

  it("is null with no such night", () => {
    expect(showRate([])).toBeNull();
    expect(showRate([{ booked: null, reservations: 70 }])).toBeNull();
  });

  it("is null when nothing was booked", () => {
    expect(showRate([{ booked: 0, reservations: 0 }])).toBeNull();
  });
});

describe("walkInAverage", () => {
  it("averages walk-ins across all nights with reservations, rounded", () => {
    expect(
      walkInAverage([
        { covers: 200, reservations: 130 }, // 70
        { covers: 150, reservations: 100 }, // 50
        { covers: 102, reservations: 50 }, // 52
        { covers: 180, reservations: null },
      ]),
    ).toBe(57);
    expect(
      walkInAverage([
        { covers: 200, reservations: 130 }, // 70
        { covers: 150, reservations: 100 }, // 50
        { covers: 103, reservations: 50 }, // 53
      ]),
    ).toBe(58);
  });

  it("is null with no walk-in figure, and 0 is not null", () => {
    expect(walkInAverage([])).toBeNull();
    expect(walkInAverage([{ covers: 90, reservations: null }])).toBeNull();
    expect(walkInAverage([{ covers: 90, reservations: 90 }])).toBe(0);
  });
});

describe("forecastCovers", () => {
  const night = {
    booked: 148,
    walkInsApp: 76,
    walkInsChef: null,
    conditionApp: "clear",
    conditionChef: null,
    covers: null,
  } as const;
  const reserved = { value: 136, reason: "148 booked · 12 no-shows" };
  const average = { value: 76, reason: "All-nights avg 76" };
  const rainy = { value: 66, reason: "All-nights avg 76 · rain −10" };

  it("adds reservations at the show rate to the walk-in average", () => {
    expect(SHOW_RATE).toBe(0.92);
    expect(forecastCovers(night)).toEqual({
      reserved,
      appWalkIns: average,
      walkIns: average,
      covers: { value: 212, reason: "136 + 76" },
    });
  });

  it("takes 10 walk-ins off in rain or storm", () => {
    expect(BAD_WEATHER_WALK_INS).toBe(10);
    expect(forecastCovers({ ...night, conditionApp: "rain" })).toEqual({
      reserved,
      appWalkIns: rainy,
      walkIns: rainy,
      covers: { value: 202, reason: "136 + 66" },
    });
    const stormy = { value: 66, reason: "All-nights avg 76 · storm −10" };
    expect(forecastCovers({ ...night, conditionApp: "storm" })).toEqual({
      reserved,
      appWalkIns: stormy,
      walkIns: stormy,
      covers: { value: 202, reason: "136 + 66" },
    });
  });

  it("leaves walk-ins alone when cloudy or the weather is unknown", () => {
    for (const conditionApp of ["cloudy", null] as const) {
      expect(forecastCovers({ ...night, conditionApp })).toEqual({
        reserved,
        appWalkIns: average,
        walkIns: average,
        covers: { value: 212, reason: "136 + 76" },
      });
    }
  });

  it("uses the chef's condition over the app's", () => {
    expect(forecastCovers({ ...night, conditionChef: "rain" })).toEqual({
      reserved,
      appWalkIns: rainy,
      walkIns: rainy,
      covers: { value: 202, reason: "136 + 66" },
    });
    expect(
      forecastCovers({
        ...night,
        conditionApp: "rain",
        conditionChef: "clear",
      }),
    ).toEqual({
      reserved,
      appWalkIns: average,
      walkIns: average,
      covers: { value: 212, reason: "136 + 76" },
    });
  });

  it("shows saved covers over the worked-out total", () => {
    expect(forecastCovers({ ...night, covers: 190 })).toEqual({
      reserved,
      appWalkIns: average,
      walkIns: average,
      covers: { value: 190, reason: "136 + 76" },
    });
  });

  it("keeps saved covers of 0", () => {
    expect(forecastCovers({ ...night, covers: 0 }).covers).toEqual({
      value: 0,
      reason: "136 + 76",
    });
  });

  it("floors walk-ins at 0 after the weather adjustment", () => {
    const floored = { value: 0, reason: "All-nights avg 6 · rain −6" };
    expect(
      forecastCovers({ ...night, walkInsApp: 6, conditionApp: "rain" }),
    ).toEqual({
      reserved,
      appWalkIns: floored,
      walkIns: floored,
      covers: { value: 136, reason: "136 + 0" },
    });
    const none = { value: 0, reason: "All-nights avg 0" };
    expect(
      forecastCovers({ ...night, walkInsApp: 0, conditionApp: "rain" }),
    ).toEqual({
      reserved,
      appWalkIns: none,
      walkIns: none,
      covers: { value: 136, reason: "136 + 0" },
    });
  });

  it("uses the chef's walk-ins and keeps the app's beside them", () => {
    expect(
      forecastCovers({ ...night, walkInsChef: 90, conditionApp: "rain" }),
    ).toEqual({
      reserved,
      appWalkIns: rainy,
      walkIns: { value: 90, reason: "Chef's number" },
      covers: { value: 226, reason: "136 + 90" },
    });
  });

  it("takes a chef override of 0", () => {
    expect(forecastCovers({ ...night, walkInsChef: 0 })).toEqual({
      reserved,
      appWalkIns: average,
      walkIns: { value: 0, reason: "Chef's number" },
      covers: { value: 136, reason: "136 + 0" },
    });
  });

  it("takes a chef override with no walk-in average", () => {
    expect(
      forecastCovers({ ...night, walkInsApp: null, walkInsChef: 40 }),
    ).toEqual({
      reserved,
      appWalkIns: null,
      walkIns: { value: 40, reason: "Chef's number" },
      covers: { value: 176, reason: "136 + 40" },
    });
  });

  it("has no covers until bookings and a walk-in number are set", () => {
    expect(forecastCovers({ ...night, booked: null })).toEqual({
      reserved: null,
      appWalkIns: average,
      walkIns: average,
      covers: null,
    });
    expect(forecastCovers({ ...night, walkInsApp: null })).toEqual({
      reserved,
      appWalkIns: null,
      walkIns: null,
      covers: null,
    });
  });

  it("treats 0 booked as known", () => {
    expect(forecastCovers({ ...night, booked: 0 })).toEqual({
      reserved: { value: 0, reason: "0 booked · 0 no-shows" },
      appWalkIns: average,
      walkIns: average,
      covers: { value: 76, reason: "0 + 76" },
    });
  });
});

describe("savedCovers", () => {
  const night = {
    booked: 148,
    walkInsApp: 76,
    walkInsChef: null,
    conditionApp: "clear",
    conditionChef: null,
  } as const;

  it("is the worked-out total, or null while it can't be worked out", () => {
    expect(savedCovers(night)).toBe(212);
    expect(savedCovers({ ...night, booked: null })).toBeNull();
  });
});
