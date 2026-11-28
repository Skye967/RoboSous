// Pacific time, because the demo restaurant is in Portland (zip 97214).
// Restaurant's Settings will replace this with each restaurant's own time zone.
export const TIME_ZONE = "America/Los_Angeles";

// Today's date (yyyy-mm-dd, which en-CA formats) in timeZone. An unknown zone
// throws.
export function today(timeZone: string): string {
  return new Date().toLocaleDateString("en-CA", { timeZone });
}
