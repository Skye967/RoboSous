import { z } from "zod";
import type { weatherConditionEnum } from "@/db/schema";

type WeatherCondition = (typeof weatherConditionEnum.enumValues)[number];

export type Weather = { temp: number; condition: WeatherCondition };

// Dinner service in the restaurant's local hours, both ends included.
const DINNER_START = 17;
const DINNER_END = 21;

// Geocoding and the weather call share one budget. Tonight's is short so a
// slow API holds up a screen for at most this long before the chef enters the
// weather by hand. An import's is longer: nobody is waiting on it by the
// second, and Open-Meteo occasionally stalls a response for several seconds,
// which would otherwise cost every night in the import its weather.
const TONIGHT_TIMEOUT_MS = 5000;
const IMPORT_TIMEOUT_MS = 15000;

// WMO weather codes as Open-Meteo reports them. The groups rise with
// severity, so the worst hour of a night is the one with the highest code.
// Snow counts as rain: there is no snow condition, and forecastCovers in
// lib/covers.ts cuts walk-ins for rain and storm alike.
export function conditionFor(code: number): WeatherCondition | null {
  if (code === 0 || code === 1) return "clear";
  if (code === 2 || code === 3 || code === 45 || code === 48) return "cloudy";
  if ((code >= 51 && code <= 67) || (code >= 71 && code <= 86)) return "rain";
  if (code >= 95 && code <= 99) return "storm";
  return null;
}

const hourlySchema = z.object({
  hourly: z
    .object({
      time: z.array(z.string()),
      temperature_2m: z.array(z.number().nullable()),
      weather_code: z.array(z.number().nullable()),
    })
    .refine(
      (h) =>
        h.temperature_2m.length === h.time.length &&
        h.weather_code.length === h.time.length,
      "hourly arrays differ in length",
    ),
});

export type Hourly = z.infer<typeof hourlySchema>["hourly"];

// Each night's weather over the dinner hours: the worst condition and the
// mean temperature, rounded to whole °F. An hour counts only with both a
// temperature and a known code; a night with no such hour is left out.
// Times are local wall-clock strings ("2026-11-19T19:00") in the time zone
// the request names.
export function summarize(hourly: Hourly): Map<string, Weather> {
  const nights = new Map<string, { temps: number[]; code: number }>();
  hourly.time.forEach((time, i) => {
    const hour = Number(time.slice(11, 13));
    const temp = hourly.temperature_2m[i];
    const code = hourly.weather_code[i];
    if (hour < DINNER_START || hour > DINNER_END) return;
    if (temp === null || code === null || conditionFor(code) === null) return;
    const date = time.slice(0, 10);
    const night = nights.get(date);
    if (night) {
      night.temps.push(temp);
      night.code = Math.max(night.code, code);
    } else {
      nights.set(date, { temps: [temp], code });
    }
  });

  const weather = new Map<string, Weather>();
  for (const [date, { temps, code }] of nights) {
    weather.set(date, {
      temp: Math.round(temps.reduce((sum, t) => sum + t, 0) / temps.length),
      condition: conditionFor(code)!,
    });
  }
  return weather;
}

const geocodeSchema = z.object({
  results: z
    .array(
      z.object({
        latitude: z.number(),
        longitude: z.number(),
        timezone: z.string(),
        postcodes: z.array(z.string()).optional(),
      }),
    )
    .optional(),
});

async function getJson(
  url: string,
  params: Record<string, string>,
  signal: AbortSignal,
): Promise<unknown> {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, {
    signal,
  });
  if (!response.ok) {
    // Open-Meteo explains a rejected request in the body's `reason`.
    const body = await response.json().catch(() => null);
    throw new Error(`${url} ${response.status} ${body?.reason ?? ""}`);
  }
  return response.json();
}

// Locates the zip, works out today's date in its time zone, and fetches the
// nights `pick` chooses from that date, in one request from the earliest to
// the latest, with hours in the same zone. Any failure, a zip the geocoder
// doesn't place included, is logged and gives an empty map, so the caller
// leaves the weather null for the chef to enter.
async function nightsWeather(
  url: string,
  zip: string,
  pick: (today: string) => string[],
  timeoutMs: number,
): Promise<Map<string, Weather>> {
  try {
    const signal = AbortSignal.timeout(timeoutMs);
    // The geocoder is a fuzzy name search ("1234" finds Schenectady), so a
    // place counts only when its postcodes include the zip.
    const { results } = geocodeSchema.parse(
      await getJson(
        "https://geocoding-api.open-meteo.com/v1/search",
        { name: zip, count: "1", countryCode: "US" },
        signal,
      ),
    );
    const place = results?.[0];
    if (!place?.postcodes?.includes(zip)) {
      console.error(`Weather: no location for zip ${zip}`);
      return new Map();
    }

    // en-CA formats as yyyy-mm-dd. An unknown zone throws, and lands below.
    const today = new Date().toLocaleDateString("en-CA", {
      timeZone: place.timezone,
    });
    const dates = pick(today).toSorted();
    if (dates.length === 0) return new Map();

    const { hourly } = hourlySchema.parse(
      await getJson(
        url,
        {
          latitude: String(place.latitude),
          longitude: String(place.longitude),
          hourly: "temperature_2m,weather_code",
          temperature_unit: "fahrenheit",
          timezone: place.timezone,
          start_date: dates[0],
          end_date: dates[dates.length - 1],
        },
        signal,
      ),
    );
    const wanted = new Set(dates);
    const weather = new Map(
      [...summarize(hourly)].filter(([date]) => wanted.has(date)),
    );
    if (weather.size === 0) {
      console.error(
        `Weather: no usable dinner hours for ${dates[0]} to ${dates[dates.length - 1]}`,
      );
    }
    return weather;
  } catch (error) {
    console.error("Weather fetch failed:", error);
    return new Map();
  }
}

// Tonight's forecast, for today's date in the zip's own time zone, which the
// server's clock can't give: in UTC the date turns over at 4pm on the West
// Coast and during dinner on the East. The date comes back with the weather so
// the caller can check it is the night it is saving. Null when it can't be
// fetched.
export async function tonightsWeather(
  zip: string,
): Promise<({ date: string } & Weather) | null> {
  const weather = await nightsWeather(
    "https://api.open-meteo.com/v1/forecast",
    zip,
    (today) => [today],
    TONIGHT_TIMEOUT_MS,
  );
  const [night] = weather;
  return night ? { date: night[0], ...night[1] } : null;
}

// The actual weather on past nights (yyyy-mm-dd), from Open-Meteo's archive.
// Only nights before today in the zip's time zone are fetched: the archive
// fills today's later hours with forecast values, and rejects a future date.
// Its most recent days are model analysis it may later revise; the import must
// fill service_record's temp and condition only where they are null, so a
// recent night keeps its first values. A sparse set of nights fetches every
// day between them. A night it has no weather for is missing from the map.
export async function actualWeather(
  zip: string,
  dates: string[],
): Promise<Map<string, Weather>> {
  const valid = dates.filter((date) => z.iso.date().safeParse(date).success);
  if (valid.length === 0) return new Map();
  return nightsWeather(
    "https://archive-api.open-meteo.com/v1/archive",
    zip,
    (today) => valid.filter((date) => date < today),
    IMPORT_TIMEOUT_MS,
  );
}
