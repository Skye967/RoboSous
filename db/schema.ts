import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

export const prepTypeEnum = pgEnum("prep_type", ["forecast", "par"]);

// Pans name their depth, because a ⅓ pan 6" holds half again a 4"; servings
// per container come from the recipe's own batch, not a container's volume.
// ORDER BY follows this order.
export const containerEnum = pgEnum("container", [
  "sixth_pan_2_5in",
  "sixth_pan_4in",
  "sixth_pan_6in",
  "third_pan_2_5in",
  "third_pan_4in",
  "third_pan_6in",
  "half_pan_2_5in",
  "half_pan_4in",
  "half_pan_6in",
  "full_pan_2_5in",
  "full_pan_4in",
  "full_pan_6in",
  "pint_deli",
  "quart_deli",
  "cambro_2qt",
  "cambro_4qt",
  "cambro_6qt",
  "cambro_8qt",
  "cambro_12qt",
  "cambro_22qt",
  "squeeze_bottle",
  "each",
]);

// No trigger maintains updated_at: Drizzle's update() and onConflictDoUpdate()
// set it, but an UPDATE run through db.execute does not.
const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => sql`now()`),
};

export const restaurant = pgTable(
  "restaurant",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    name: text().notNull(),
    zip: text().notNull(),
    hasPatio: boolean("has_patio").notNull().default(false),
    seatsInside: integer("seats_inside").notNull(),
    seatsPatio: integer("seats_patio").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check(
      "restaurant_seats",
      sql`${t.seatsInside} >= 0 and ${t.seatsPatio} >= 0`,
    ),
  ],
);

export const dish = pgTable(
  "dish",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    name: text().notNull(),
    posName: text("pos_name").notNull(),
    active: boolean().notNull().default(true),
    special: boolean().notNull().default(false),
    // A special's nightly sales, which the forecast uses until it has sales
    // history; kept on every dish so switching Special on keeps it.
    estimate: integer().notNull(),
    ...timestamps,
  },
  (t) => [check("dish_estimate", sql`${t.estimate} >= 0`)],
);

// par, min_level and containers_per_batch are in the recipe's container, and
// can be fractions of one.
export const recipe = pgTable(
  "recipe",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    name: text().notNull(),
    prepType: prepTypeEnum("prep_type").notNull(),
    container: containerEnum().notNull(),
    containersPerBatch: numeric("containers_per_batch", {
      mode: "number",
    }).notNull(),
    servingsPerBatch: integer("servings_per_batch"),
    par: numeric({ mode: "number" }),
    minLevel: numeric("min_level", { mode: "number" }),
    prepMinutes: integer("prep_minutes").notNull(),
    active: boolean().notNull().default(true),
    ...timestamps,
  },
  (t) => [
    // A forecast recipe has servings per batch, and its optional par is the
    // minimum before service. A par recipe has no servings; par is what it is
    // made back up to, and the optional min_level is "prep when below".
    check(
      "recipe_kind",
      sql`(${t.prepType} = 'forecast' and ${t.servingsPerBatch} is not null and ${t.minLevel} is null)
        or (${t.prepType} = 'par' and ${t.par} is not null and ${t.servingsPerBatch} is null)`,
    ),
    // numeric takes NaN and Infinity, and Postgres sorts NaN above every
    // number, so `> 0` alone lets both through. NULL passes a check, so the
    // optional amounts are bounded only when set.
    check(
      "recipe_amounts",
      sql`${t.containersPerBatch} > 0 and ${t.containersPerBatch} < 'Infinity'
        and ${t.servingsPerBatch} > 0
        and ${t.par} > 0 and ${t.par} < 'Infinity'
        and ${t.minLevel} > 0 and ${t.minLevel} <= ${t.par}
        and ${t.prepMinutes} >= 0`,
    ),
  ],
);

// Only forecast recipes belong on a plate. A composite foreign key could
// enforce that only by copying prep_type onto dish_component, so the app does
// instead: anything that writes a component, or switches a recipe with
// components to par, has to check it.
export const dishComponent = pgTable(
  "dish_component",
  {
    dishId: integer("dish_id")
      .notNull()
      .references(() => dish.id, { onDelete: "cascade" }),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipe.id, { onDelete: "cascade" }),
    // Servings of the recipe on one plate; can be a fraction.
    servings: numeric({ mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.dishId, t.recipeId] }),
    check(
      "dish_component_servings",
      sql`${t.servings} > 0 and ${t.servings} < 'Infinity'`,
    ),
  ],
);
