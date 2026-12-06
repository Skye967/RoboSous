// The screen of Dishes, Recipes and Settings. The tabs layout pads it and the
// Restaurant layout spaces it from Dishes' and Recipes' list.
export const pane = "flex flex-1 flex-col gap-4";

// Dishes' and Recipes' list above the pane: `ItemList`'s bar, and its items
// when open.
export const list = "flex shrink-0 flex-col gap-1 border-b pb-3";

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

// What Dishes', Recipes' and Settings' Server Actions return: null when
// saved, else the message to show.
export type Result = { error: string } | null;

export const FAILED = { error: "Couldn't save. Try again." };
export const INVALID = { error: "Check the details and try again." };
export const NO_RESTAURANT = { error: "No restaurant yet." };
export const RESET_FAILED = { error: "Couldn't reset the demo. Try again." };

// A Server Action's result, or a failed request's message, such as on a
// dropped connection.
export function send<T>(request: Promise<T>, message = FAILED.error) {
  return request.catch(() => ({ error: message }));
}
