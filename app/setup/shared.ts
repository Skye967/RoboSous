// The padding around a Setup screen's content, beside the nav and, on
// Dishes and Recipes, the list. The bottom pads the safe-area inset, since
// Setup has no tab bar.
export const pane =
  "flex min-w-0 flex-1 flex-col gap-4 px-7 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]";

// A list beside the pane, and each line in it, the picked one marked by
// aria-current.
export const list =
  "flex shrink-0 flex-col gap-1 border-b px-3 py-6 lg:w-68 lg:border-r lg:border-b-0 lg:pb-[max(1.5rem,env(safe-area-inset-bottom))]";
export const listItem =
  "flex min-h-14 flex-col justify-center gap-0.5 rounded-xl px-3 py-2 aria-[current=page]:bg-primary-tint aria-[current=page]:text-primary-text-strong";

export function servingsUnit(n: number) {
  return n === 1 ? "serving" : "servings";
}

export function servings(n: number) {
  return `${n} ${servingsUnit(n)}`;
}

// Whether a save sends any field besides id, which a Server Action's schema
// refines on: Drizzle throws on an empty set().
export function hasFields(d: object) {
  return Object.entries(d).some(([key, v]) => key !== "id" && v !== undefined);
}

// The order Dishes lists a plate's recipes in, on the server and as a tap
// adds one, so a save's re-render doesn't move them.
export function byName(a: { name: string }, b: { name: string }) {
  return a.name.localeCompare(b.name);
}

// "Short rib and Half chicken", "A, B and C".
export function names(list: string[]) {
  return list.length < 2
    ? list.join("")
    : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`;
}

// What Setup's Server Actions return: null when saved, else the message to
// show.
export type Result = { error: string } | null;

export const FAILED = { error: "Couldn't save. Try again." };
export const INVALID = { error: "Check the details and try again." };
export const NO_RESTAURANT = { error: "No restaurant yet." };

// A Server Action's result, or a failed request's message, such as on a
// dropped connection.
export function send<T>(request: Promise<T>, message = FAILED.error) {
  return request.catch(() => ({ error: message }));
}
