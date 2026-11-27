import { DrizzleQueryError } from "drizzle-orm/errors";

// The unique index a failed write broke, or null when it failed otherwise.
// Drizzle wraps pg's error, which carries the code and the index's name.
export function uniqueViolation(error: unknown) {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (
    cause instanceof Error &&
    "code" in cause &&
    cause.code === "23505" &&
    "constraint" in cause
  ) {
    return cause.constraint;
  }
  return null;
}
