import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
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
    seats: integer().notNull(),
    ...timestamps,
  },
  (t) => [check("restaurant_seats", sql`${t.seats} >= 0`)],
);

// A value that is not empty and has no whitespace at either end. Postgres `\s`
// misses some characters JavaScript's trim() strips, such as a no-break space,
// so this is looser than the app's trim.
const trimmed = (column: AnyPgColumn) => sql`${column} ~ '^\\S(.*\\S)?$'`;

export const dish = pgTable(
  "dish",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    name: text().notNull(),
    // Unique only among active dishes, ignoring case, so a switched-off dish
    // keeps its sales while a replacement takes its POS name, which the import
    // keeps by the rule on dishSale. Switching a dish back on fails while
    // another active dish has its POS name in any case. Anything that saves a
    // POS name must trim it, and matching must compare lower(pos_name) on both
    // sides, the index's expression. The check rejects untrimmed or empty
    // names.
    posName: text("pos_name").notNull(),
    active: boolean().notNull().default(true),
    special: boolean().notNull().default(false),
    // A special's nightly sales, which the forecast uses until the dish has
    // sold any on a night with covers; kept on every dish so switching Special
    // on keeps it.
    estimate: integer().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("dish_pos_name")
      .on(t.restaurantId, sql`lower(${t.posName})`)
      .where(sql`${t.active}`),
    check("dish_pos_name_trimmed", trimmed(t.posName)),
    check("dish_estimate", sql`${t.estimate} >= 0`),
  ],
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

// Only dinner is served; service is in each night's unique key, so adding one
// is a new enum value, not a key change.
export const serviceEnum = pgEnum("service", ["dinner"]);

export const weatherConditionEnum = pgEnum("weather_condition", [
  "clear",
  "cloudy",
  "rain",
  "storm",
]);

// The night as expected, written the morning of service. It matches its
// service_record on restaurant + date + service rather than a foreign key,
// because imported history has no forecast.
//
// Each _app column is the app's number and its _chef twin the chef's
// override. A null _chef column means not overridden; "Reset to app" must set
// it back to null rather than copy the app value.
//
// walk_ins_app is the average walk-ins over all past nights with a walk-in
// figure, rounded to whole covers, kept before the weather adjustment so it
// follows edits to the condition. It is null when there is no such night yet;
// null is not 0. walk_ins_chef, when set, replaces the adjusted number. The
// forecast must floor the walk-ins at 0 after the weather adjustment; the
// counts check rejects a negative covers.
//
// covers is the forecast rounded to whole covers, saved so a past night's
// forecast doesn't change with the show rate and adjustment. It stays null
// until booked and a walk-in number are set. While the night is today or
// ahead, walk_ins_app and covers must be recalculated and saved whenever
// booked, walk_ins_chef, condition_app or condition_chef changes; once the
// night has passed, neither must change, so it never absorbs its own result.
//
// booked is null until the chef enters the night's bookings; null is not 0:
// the show rate must leave out a night whose booked or reservations is null.
// temp_app and condition_app are null when no weather was fetched.
// Temperatures are whole °F.
export const serviceForecast = pgTable(
  "service_forecast",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    date: date().notNull(),
    service: serviceEnum().notNull().default("dinner"),
    booked: integer(),
    covers: integer(),
    walkInsApp: integer("walk_ins_app"),
    walkInsChef: integer("walk_ins_chef"),
    tempApp: integer("temp_app"),
    tempChef: integer("temp_chef"),
    conditionApp: weatherConditionEnum("condition_app"),
    conditionChef: weatherConditionEnum("condition_chef"),
    ...timestamps,
  },
  (t) => [
    unique().on(t.restaurantId, t.date, t.service),
    check(
      "service_forecast_counts",
      sql`${t.booked} >= 0 and ${t.covers} >= 0 and ${t.walkInsApp} >= 0
        and ${t.walkInsChef} >= 0`,
    ),
    check(
      "service_forecast_covers",
      sql`${t.covers} is null or (${t.booked} is not null
        and coalesce(${t.walkInsChef}, ${t.walkInsApp}) is not null)`,
    ),
  ],
);

// One row per recipe counted that morning, in the recipe's container. A
// recipe with no row was not counted.
export const itemCount = pgTable(
  "item_count",
  {
    serviceForecastId: integer("service_forecast_id")
      .notNull()
      .references(() => serviceForecast.id, { onDelete: "cascade" }),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipe.id),
    amount: numeric({ mode: "number" }).notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.serviceForecastId, t.recipeId] }),
    check(
      "item_count_amount",
      sql`${t.amount} >= 0 and ${t.amount} < 'Infinity'`,
    ),
  ],
);

export const prepList = pgTable("prep_list", {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  serviceForecastId: integer("service_forecast_id")
    .notNull()
    .unique()
    .references(() => serviceForecast.id, { onDelete: "cascade" }),
  printedAt: timestamp("printed_at", { withTimezone: true }),
  ...timestamps,
});

// forecast_amount is the recipe's target in containers (for a par recipe, its
// par). It and batches_app must be saved when the list is built and not
// recalculated, so the batches don't shift under the cooks during the day. A
// null batches_chef means not overridden. A line is covered, no prep
// needed, when batches_app is 0 with no batches_chef and no note.
export const prepItem = pgTable(
  "prep_item",
  {
    prepListId: integer("prep_list_id")
      .notNull()
      .references(() => prepList.id, { onDelete: "cascade" }),
    recipeId: integer("recipe_id")
      .notNull()
      .references(() => recipe.id),
    forecastAmount: numeric("forecast_amount", { mode: "number" }).notNull(),
    batchesApp: numeric("batches_app", { mode: "number" }).notNull(),
    batchesChef: numeric("batches_chef", { mode: "number" }),
    note: text(),
    done: boolean().notNull().default(false),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.prepListId, t.recipeId] }),
    check(
      "prep_item_amounts",
      sql`${t.forecastAmount} >= 0 and ${t.forecastAmount} < 'Infinity'
        and ${t.batchesApp} >= 0 and ${t.batchesApp} < 'Infinity'
        and ${t.batchesChef} >= 0 and ${t.batchesChef} < 'Infinity'`,
    ),
  ],
);

// The night as it happened, from the POS after service. service_report is
// the raw report, kept so a different POS layout loses nothing; the app must
// not edit it. Anything the forecast reads is a column of its own.
//
// Walk-ins = covers − reservations. reservations is null until the chef
// enters it when the POS reports only total covers. temp and condition are
// the actual weather, each null when not known for that night.
//
// A re-import must replace only what the POS provides: service_report,
// covers, the night's dish_sale lines, and reservations only when the export
// has them. It must fill temp and condition only where they are null.
export const serviceRecord = pgTable(
  "service_record",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    date: date().notNull(),
    service: serviceEnum().notNull().default("dinner"),
    serviceReport: jsonb("service_report").notNull(),
    covers: integer().notNull(),
    reservations: integer(),
    temp: integer(),
    condition: weatherConditionEnum(),
    ...timestamps,
  },
  (t) => [
    unique().on(t.restaurantId, t.date, t.service),
    check(
      "service_record_counts",
      sql`${t.covers} >= 0 and ${t.reservations} >= 0
        and ${t.reservations} <= ${t.covers}`,
    ),
  ],
);

// dish_id is null when the POS name matches no dish; pos_name keeps the line
// so it can be matched later. A report that repeats a POS name has to be
// summed into one line first. A re-import must keep the dish_id of a POS name
// already on that night and match only lines without one, so a switched-off
// dish keeps its sales. Restaurant's saveDish links that name's lines without one,
// on every night, when a dish takes the POS name or is switched back on. A
// linked line keeps its dish after the dish's POS name changes, so its
// history carries over.
export const dishSale = pgTable(
  "dish_sale",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    serviceRecordId: integer("service_record_id")
      .notNull()
      .references(() => serviceRecord.id, { onDelete: "cascade" }),
    dishId: integer("dish_id").references(() => dish.id),
    posName: text("pos_name").notNull(),
    qty: integer().notNull(),
    ...timestamps,
  },
  (t) => [
    unique().on(t.serviceRecordId, t.posName),
    check("dish_sale_pos_name_trimmed", trimmed(t.posName)),
    check("dish_sale_qty", sql`${t.qty} >= 0`),
  ],
);

// The order tool's tables. A guide item's vendor belongs to the guide item's
// restaurant, and a line's guide item to its count's restaurant; the database
// doesn't enforce either. Count lines copy the item's name and unit, and order
// lines also its vendor's name and par, so a past day keeps them after the item
// is edited or deleted. A day not yet locked must follow the fields edited on
// its items and their vendors.

export const vendor = pgTable(
  "vendor",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    name: text().notNull(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("vendor_name").on(t.restaurantId, sql`lower(${t.name})`),
    check("vendor_name_trimmed", trimmed(t.name)),
  ],
);

// Names here, on vendor and on the lines follow dish.pos_name's rule: trimmed
// before saving, and matched on lower(name) on both sides, the unique indexes'
// expression. par is in the item's unit. 0 means order none, since par − count
// is never above 0; null means no par, and the chef sets the item's amount on
// the order list. The upper bound keeps ceil(par − count) within amount_app's
// integer; order_line's par check repeats it.
export const guideItem = pgTable(
  "guide_item",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    vendorId: integer("vendor_id")
      .notNull()
      .references(() => vendor.id),
    name: text().notNull(),
    unit: text().notNull(),
    par: numeric({ mode: "number" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("guide_item_name").on(t.restaurantId, sql`lower(${t.name})`),
    check("guide_item_name_trimmed", trimmed(t.name)),
    check("guide_item_unit_trimmed", trimmed(t.unit)),
    check("guide_item_par", sql`${t.par} >= 0 and ${t.par} < 1000000`),
  ],
);

export const countStatusEnum = pgEnum("count_status", ["draft", "submitted"]);

// business_date is the business day, which ends at 4am in the restaurant's
// TIME_ZONE (lib/time-zone.ts); businessDate in lib/business-date.ts works it
// out. Server Actions must refuse writes to a day whose business date has
// passed (isLocked); nothing stores that it is locked. status must become
// submitted once the chef has reviewed the count and the order list is built;
// it is not the lock. photos holds the count sheet's photo URLs, in page order.
// read_photos holds those of them a read has tried, in the same order, one
// that couldn't be read included, as the chef may have added its items by
// hand. A page in it that is retaken or removed must clear the lines and it,
// since its items can't be told apart from the other pages' once summed.
export const inventoryCount = pgTable(
  "inventory_count",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    restaurantId: integer("restaurant_id")
      .notNull()
      .references(() => restaurant.id),
    businessDate: date("business_date").notNull(),
    status: countStatusEnum().notNull().default("draft"),
    photos: jsonb().$type<string[]>().notNull().default([]),
    readPhotos: jsonb("read_photos").$type<string[]>().notNull().default([]),
    ...timestamps,
  },
  (t) => [
    unique().on(t.restaurantId, t.businessDate),
    // A jsonb 'null' or object would pass NOT NULL.
    check("inventory_count_photos", sql`jsonb_typeof(${t.photos}) = 'array'`),
    check(
      "inventory_count_read_photos",
      sql`jsonb_typeof(${t.readPhotos}) = 'array'`,
    ),
  ],
);

// An item with no row was not counted; a blank line on the sheet must not
// become a row. A line for an item already on the count, from another page or
// picked at review, matched by guide_item_id or by lower(name), must be summed
// into that line. position orders the count's lines: the sheet's order, then
// lines added later, by a read or by the chef, after them. section is the
// heading a line was under; section, like names, must be trimmed, and
// a blank one saved as null. added_by_chef marks a line the chef added at
// review rather than one read from the sheet, and changed_by_chef one whose
// quantity the chef changed there, by its steppers or by Pick item summing a
// line into it. It stays set when the count is stepped back to what was read,
// as the read quantity isn't kept; a page read later summed into a line
// doesn't set it.
//
// On both line tables, guide_item_id leads its unique key so deleting a guide
// item finds its lines by index; the name index serves the cascade from
// inventory_count.
export const countLine = pgTable(
  "count_line",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    inventoryCountId: integer("inventory_count_id")
      .notNull()
      .references(() => inventoryCount.id, { onDelete: "cascade" }),
    guideItemId: integer("guide_item_id").references(() => guideItem.id, {
      onDelete: "set null",
    }),
    name: text().notNull(),
    unit: text().notNull(),
    quantity: numeric({ mode: "number" }).notNull(),
    section: text(),
    position: integer().notNull(),
    addedByChef: boolean("added_by_chef").notNull().default(false),
    changedByChef: boolean("changed_by_chef").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("count_line_name").on(
      t.inventoryCountId,
      sql`lower(${t.name})`,
    ),
    unique().on(t.guideItemId, t.inventoryCountId),
    check("count_line_name_trimmed", trimmed(t.name)),
    check("count_line_unit_trimmed", trimmed(t.unit)),
    check("count_line_section_trimmed", trimmed(t.section)),
    check(
      "count_line_quantity",
      sql`${t.quantity} >= 0 and ${t.quantity} < 'Infinity'`,
    ),
  ],
);

// An order line pairs with its count line on lower(name). When a count line's
// name or guide item changes, its order line must follow (name, guide item,
// unit, vendor name and par) in the same write. A day has one order line per
// item: a write that would add or rename a line onto an item or name the day
// already has must merge the two, keeping the existing line's chef values;
// a guide item rename onto such a name is refused instead.
// added_by_chef marks a line the chef added by hand, for an item that wasn't
// counted or a one-off. Once made, order lines are updated in place rather
// than rebuilt from the count (followCount), so these lines and every line's
// chef values survive. A one-off, an item not in the guide, has no
// guide_item_id and needs a unit and a vendor from the chef; so does a line
// after its guide item is deleted, which keeps its copied fields.
//
// amount_app is null when the app has no amount: the item has no par or wasn't
// counted. A null amount_chef means not overridden, as on service_forecast;
// "Reset to app" must set amount_chef and count_at_edit back to null.
// count_at_edit is the item's count when the chef last set amount_chef, and
// null when the item wasn't counted.
//
// vendor_name is the guide's vendor, or a one-off's, and follows guide edits.
// vendor_name_chef is the chef's Change vendor for that day and wins; changing
// back to vendor_name must save it as null, and Reset to app leaves it. The
// line is grouped under lower(coalesce(vendor_name_chef, vendor_name)). A
// vendor rename must update both columns on a day not yet locked where they
// equal the old name, ignoring case.
export const orderLine = pgTable(
  "order_line",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    inventoryCountId: integer("inventory_count_id")
      .notNull()
      .references(() => inventoryCount.id, { onDelete: "cascade" }),
    guideItemId: integer("guide_item_id").references(() => guideItem.id, {
      onDelete: "set null",
    }),
    name: text().notNull(),
    unit: text().notNull(),
    vendorName: text("vendor_name").notNull(),
    vendorNameChef: text("vendor_name_chef"),
    par: numeric({ mode: "number" }),
    amountApp: integer("amount_app"),
    amountChef: integer("amount_chef"),
    countAtEdit: numeric("count_at_edit", { mode: "number" }),
    addedByChef: boolean("added_by_chef").notNull().default(false),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("order_line_name").on(
      t.inventoryCountId,
      sql`lower(${t.name})`,
    ),
    unique().on(t.guideItemId, t.inventoryCountId),
    check("order_line_name_trimmed", trimmed(t.name)),
    check("order_line_unit_trimmed", trimmed(t.unit)),
    check("order_line_vendor_name_trimmed", trimmed(t.vendorName)),
    check("order_line_vendor_name_chef_trimmed", trimmed(t.vendorNameChef)),
    check(
      "order_line_amounts",
      sql`${t.par} >= 0 and ${t.par} < 1000000
        and ${t.amountApp} >= 0 and ${t.amountChef} >= 0
        and ${t.countAtEdit} >= 0 and ${t.countAtEdit} < 'Infinity'`,
    ),
    check(
      "order_line_chef_edit",
      sql`${t.countAtEdit} is null or ${t.amountChef} is not null`,
    ),
    check(
      "order_line_amount_app",
      sql`${t.par} is not null or ${t.amountApp} is null`,
    ),
  ],
);
