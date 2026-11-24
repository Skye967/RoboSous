import type { weatherConditionEnum } from "@/db/schema";

type WeatherCondition = (typeof weatherConditionEnum.enumValues)[number];

// Placeholders for two measurements, not settings. showRate measures the
// first once nights have both booked and reservations; the weather effect
// needs walk-ins on rainy nights against dry ones, which takes months.
export const SHOW_RATE = 0.92;
export const BAD_WEATHER_WALK_INS = 10;

export type Line = { value: number; reason: string };

// Total reservations ÷ total booked, over the nights where both are known.
// Null when there is no such night, or none was booked.
export function showRate(
  nights: { booked: number | null; reservations: number | null }[],
): number | null {
  let booked = 0;
  let reservations = 0;
  for (const night of nights) {
    if (night.booked === null || night.reservations === null) continue;
    booked += night.booked;
    reservations += night.reservations;
  }
  return booked > 0 ? reservations / booked : null;
}

// The value saved as walk_ins_app: walk-ins (covers − reservations) averaged
// over every past night that has reservations, rounded, before the weather
// adjustment. Null when no night has a walk-in figure; null is not 0.
export function walkInAverage(
  nights: { covers: number; reservations: number | null }[],
): number | null {
  const walkIns = nights.flatMap((n) =>
    n.reservations === null ? [] : [n.covers - n.reservations],
  );
  if (walkIns.length === 0) return null;
  return Math.round(walkIns.reduce((sum, w) => sum + w, 0) / walkIns.length);
}

export type CoversForecast = {
  reserved: Line | null;
  // The app's walk-ins after the weather adjustment, kept beside an override
  // so the chef can see it and reset to it. Not walk_ins_app, which is saved
  // before the adjustment.
  appWalkIns: Line | null;
  walkIns: Line | null;
  covers: Line | null;
};

// Takes the service_forecast columns; the chef's walk-ins and condition, when
// set, replace the app's. Saved covers replace the worked-out total, so pass
// covers as null to work it out. Each line is null while what it needs is
// missing.
export function forecastCovers(night: {
  booked: number | null;
  walkInsApp: number | null;
  walkInsChef: number | null;
  conditionApp: WeatherCondition | null;
  conditionChef: WeatherCondition | null;
  covers: number | null;
}): CoversForecast {
  let reserved: Line | null = null;
  if (night.booked !== null) {
    const value = Math.round(night.booked * SHOW_RATE);
    reserved = {
      value,
      reason: `${night.booked} booked · ${night.booked - value} no-shows`,
    };
  }

  let appWalkIns: Line | null = null;
  if (night.walkInsApp !== null) {
    const condition = night.conditionChef ?? night.conditionApp;
    const bad = condition === "rain" || condition === "storm";
    // Capped at the average, so walk-ins floor at 0 and the reason shows
    // what was actually taken off.
    const cut = bad ? Math.min(BAD_WEATHER_WALK_INS, night.walkInsApp) : 0;
    appWalkIns = {
      value: night.walkInsApp - cut,
      reason:
        `All-nights avg ${night.walkInsApp}` +
        (cut > 0 ? ` · ${condition} −${cut}` : ""),
    };
  }

  const walkIns: Line | null =
    night.walkInsChef !== null
      ? { value: night.walkInsChef, reason: "Chef's number" }
      : appWalkIns;

  // The reason is worked out from the saved inputs, so it sums to saved covers
  // unless SHOW_RATE or BAD_WEATHER_WALK_INS changed since the save.
  const covers: Line | null =
    reserved && walkIns
      ? {
          value: night.covers ?? reserved.value + walkIns.value,
          reason: `${reserved.value} + ${walkIns.value}`,
        }
      : null;

  return { reserved, appWalkIns, walkIns, covers };
}

// The covers saved with a forecast: worked out from its other columns, or
// null while they can't give one.
export function savedCovers(
  night: Omit<Parameters<typeof forecastCovers>[0], "covers">,
): number | null {
  return forecastCovers({ ...night, covers: null }).covers?.value ?? null;
}
