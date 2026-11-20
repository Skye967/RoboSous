import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  actualWeather,
  conditionFor,
  type Hourly,
  summarize,
  tonightsWeather,
} from "./weather";

describe("conditionFor", () => {
  it("groups WMO codes into the four conditions", () => {
    for (const code of [0, 1]) expect(conditionFor(code)).toBe("clear");
    for (const code of [2, 3, 45, 48]) {
      expect(conditionFor(code)).toBe("cloudy");
    }
    // Drizzle, rain, freezing rain, snow and showers.
    for (const code of [51, 57, 61, 67, 71, 77, 80, 82, 85, 86]) {
      expect(conditionFor(code)).toBe("rain");
    }
    for (const code of [95, 96, 99]) expect(conditionFor(code)).toBe("storm");
  });

  it("is null for an unknown code", () => {
    for (const code of [4, 50, 70, 90, 100, -1]) {
      expect(conditionFor(code)).toBeNull();
    }
  });
});

// One row per hour, as [time, temperature, code].
function hourly(rows: [string, number | null, number | null][]): Hourly {
  return {
    time: rows.map((r) => r[0]),
    temperature_2m: rows.map((r) => r[1]),
    weather_code: rows.map((r) => r[2]),
  };
}

describe("summarize", () => {
  it("takes the worst condition and the rounded mean temp over 5pm–9pm", () => {
    expect(
      summarize(
        hourly([
          ["2026-11-19T16:00", 70, 95],
          ["2026-11-19T17:00", 52, 61],
          ["2026-11-19T18:00", 51, 1],
          ["2026-11-19T19:00", 50, 3],
          ["2026-11-19T20:00", 49, 2],
          ["2026-11-19T21:00", 48.6, 0],
          ["2026-11-19T22:00", 30, 99],
        ]),
      ),
    ).toEqual(new Map([["2026-11-19", { temp: 50, condition: "rain" }]]));
  });

  it("skips hours missing a temperature or a known code", () => {
    expect(
      summarize(
        hourly([
          ["2026-11-19T17:00", null, 95],
          ["2026-11-19T18:00", 60, null],
          ["2026-11-19T19:00", 40, 4],
          ["2026-11-19T20:00", 50, 2],
        ]),
      ),
    ).toEqual(new Map([["2026-11-19", { temp: 50, condition: "cloudy" }]]));
  });

  it("summarizes each night apart and leaves out one with no usable hour", () => {
    expect(
      summarize(
        hourly([
          ["2026-11-18T19:00", 55, 0],
          ["2026-11-19T19:00", null, null],
          ["2026-11-20T19:00", 45, 95],
        ]),
      ),
    ).toEqual(
      new Map([
        ["2026-11-18", { temp: 55, condition: "clear" }],
        ["2026-11-20", { temp: 45, condition: "storm" }],
      ]),
    );
  });
});

const portland = {
  results: [
    {
      latitude: 45.52,
      longitude: -122.68,
      timezone: "America/Los_Angeles",
      postcodes: ["97213", "97214", "97215"],
    },
  ],
};

// The weather request's parameters for the portland place, without its dates.
const portlandParams = {
  latitude: "45.52",
  longitude: "-122.68",
  hourly: "temperature_2m,weather_code",
  temperature_unit: "fahrenheit",
  timezone: "America/Los_Angeles",
};

function body(rows: [string, number | null, number | null][]) {
  return Response.json({ hourly: hourly(rows) });
}

let fetchMock: ReturnType<typeof vi.fn>;
let logged: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  // 6pm on 2026-11-19 in Portland, already 2026-11-20 in UTC. Only Date is
  // faked, so AbortSignal.timeout keeps real timers.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-20T02:00:00Z"));
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  logged = vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function requested(call: number): URL {
  return new URL(fetchMock.mock.calls[call][0]);
}

describe("tonightsWeather", () => {
  it("fetches the night asked for, in the zip's own hours, in °F", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(body([["2026-11-19T19:00", 48.4, 61]]));

    expect(await tonightsWeather("97214", "2026-11-19")).toEqual({
      temp: 48,
      condition: "rain",
    });

    const geocode = requested(0);
    expect(geocode.host).toBe("geocoding-api.open-meteo.com");
    expect(Object.fromEntries(geocode.searchParams)).toEqual({
      name: "97214",
      count: "1",
      countryCode: "US",
    });
    const weather = requested(1);
    expect(weather.host).toBe("api.open-meteo.com");
    expect(Object.fromEntries(weather.searchParams)).toEqual({
      ...portlandParams,
      start_date: "2026-11-19",
      end_date: "2026-11-19",
    });
    // One timeout covers both calls.
    const [[, first], [, second]] = fetchMock.mock.calls;
    expect(first.signal).toBeInstanceOf(AbortSignal);
    expect(second.signal).toBe(first.signal);
    expect(logged).not.toHaveBeenCalled();
  });

  it("fetches the date it is given, not the zip's own today", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(body([["2026-11-20T19:00", 50.2, 3]]));

    expect(await tonightsWeather("97214", "2026-11-20")).toEqual({
      temp: 50,
      condition: "cloudy",
    });
    expect(requested(1).searchParams.get("start_date")).toBe("2026-11-20");
    expect(requested(1).searchParams.get("end_date")).toBe("2026-11-20");
  });

  it("is null when the geocoder finds nothing for the zip", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({ generationtime_ms: 0.1 }));
    expect(await tonightsWeather("97239", "2026-11-19")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("is null when the place found doesn't have the zip", async () => {
    fetchMock.mockResolvedValueOnce(Response.json(portland));
    expect(await tonightsWeather("1234", "2026-11-19")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("is null when the geocoder fails", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await tonightsWeather("97214", "2026-11-19")).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("is null when the forecast API rejects the request", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(
        Response.json(
          { error: true, reason: "start_date out of range" },
          { status: 400 },
        ),
      );
    expect(await tonightsWeather("97214", "2026-11-19")).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
    expect(String(logged.mock.calls[0][1])).toContain(
      "start_date out of range",
    );
  });

  it("is null when the forecast API errors without a JSON body", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(new Response("Bad gateway", { status: 502 }));
    expect(await tonightsWeather("97214", "2026-11-19")).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("is null when the forecast fetch itself fails", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockRejectedValueOnce(new TypeError("fetch failed"));
    expect(await tonightsWeather("97214", "2026-11-19")).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("is null when the response isn't the expected shape", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(
        Response.json({ hourly: { time: "2026-11-19T19:00" } }),
      );
    expect(await tonightsWeather("97214", "2026-11-19")).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("is null when the hourly arrays differ in length", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(
        Response.json({
          hourly: {
            time: ["2026-11-19T18:00", "2026-11-19T19:00"],
            temperature_2m: [48],
            weather_code: [61, 61],
          },
        }),
      );
    expect(await tonightsWeather("97214", "2026-11-19")).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("is null when the forecast has no dinner hours for tonight", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(
        body([
          ["2026-11-19T12:00", 55, 0],
          ["2026-11-19T23:00", 44, 0],
        ]),
      );
    expect(await tonightsWeather("97214", "2026-11-19")).toBeNull();
    expect(logged).toHaveBeenCalledTimes(1);
  });
});

describe("actualWeather", () => {
  it("fetches the archive once, from the earliest night to the latest", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(
        body([
          ["2026-11-10T19:00", 55, 0],
          ["2026-11-11T19:00", 50, 3],
          ["2026-11-12T19:00", 47, 63],
        ]),
      );

    expect(await actualWeather("97214", ["2026-11-12", "2026-11-10"])).toEqual(
      new Map([
        ["2026-11-10", { temp: 55, condition: "clear" }],
        ["2026-11-12", { temp: 47, condition: "rain" }],
      ]),
    );

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const archive = requested(1);
    expect(archive.host).toBe("archive-api.open-meteo.com");
    expect(Object.fromEntries(archive.searchParams)).toEqual({
      ...portlandParams,
      start_date: "2026-11-10",
      end_date: "2026-11-12",
    });
    expect(logged).not.toHaveBeenCalled();
  });

  it("leaves out tonight, future nights and malformed dates", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(body([["2026-11-18T19:00", 41, 2]]));

    expect(
      await actualWeather("97214", [
        "2026-11-18",
        "2026-11-19",
        "2026-11-25",
        "11/17/2026",
        "2026-02-30",
      ]),
    ).toEqual(new Map([["2026-11-18", { temp: 41, condition: "cloudy" }]]));

    expect(Object.fromEntries(requested(1).searchParams)).toMatchObject({
      start_date: "2026-11-18",
      end_date: "2026-11-18",
    });
  });

  it("only geocodes when no night has passed yet", async () => {
    fetchMock.mockResolvedValueOnce(Response.json(portland));
    expect(await actualWeather("97214", ["2026-11-19"])).toEqual(new Map());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logged).not.toHaveBeenCalled();
  });

  it("fetches nothing without a valid date", async () => {
    expect(await actualWeather("97214", [])).toEqual(new Map());
    expect(await actualWeather("97214", ["yesterday"])).toEqual(new Map());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is empty when the geocoder's time zone is unknown", async () => {
    fetchMock.mockResolvedValueOnce(
      Response.json({
        results: [{ ...portland.results[0], timezone: "Not/A_Zone" }],
      }),
    );
    expect(await actualWeather("97214", ["2026-11-10"])).toEqual(new Map());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledTimes(1);
  });

  it("is empty when the archive rejects the request", async () => {
    fetchMock
      .mockResolvedValueOnce(Response.json(portland))
      .mockResolvedValueOnce(
        Response.json({ error: true, reason: "out of range" }, { status: 400 }),
      );
    expect(await actualWeather("97214", ["2026-11-10"])).toEqual(new Map());
    expect(logged).toHaveBeenCalledTimes(1);
  });
});
