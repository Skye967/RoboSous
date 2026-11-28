"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { dish, dishSale, serviceRecord } from "@/db/schema";
import {
  MAX_CSV_BYTES,
  count,
  editCount,
  parseSalesCsv,
  readReport,
} from "@/lib/sales";
import { TIME_ZONE, today } from "@/lib/time-zone";
import { activeDishes, demoRestaurant } from "@/lib/tonight";
import { actualWeather } from "@/lib/weather";
import { formatDay } from "@/app/(tabs)/shared";

// Rows per insert into service_record (8 values a row) and dish_sale (4), so
// one stays under Postgres's 65,535 parameters however many nights or lines a
// file holds.
const CHUNK = 5000;

const importSchema = z.object({
  file: z.file().max(MAX_CSV_BYTES),
  replace: z.boolean(),
});

type ImportResult =
  | { error: string }
  // Chef edits the import would replace; nothing is written until it is sent
  // again with replace.
  | { confirm: number }
  | { imported: { nights: number; latest: string; unmatched: number } };

// Imports a POS export: each night's rows are kept raw in service_report,
// and its covers, its reservations when the export has them, and its dish
// lines replace what the night had. Reservations the export lacks stay as
// the chef entered them, and the weather fills only where it is missing. A
// dish line keeps the dish it had on that night, by POS name ignoring case,
// so a switched-off dish keeps its sales; a new line matches an active dish
// the same way, or none, which leaves it flagged as unmatched.
export async function importSales(
  input: z.input<typeof importSchema>,
): Promise<ImportResult> {
  const parsed = importSchema.safeParse(input);
  if (!parsed.success) {
    const tooBig = parsed.error.issues.some((i) => i.code === "too_big");
    return {
      error: tooBig
        ? "That file is too big to import."
        : "Couldn't import. Try again.",
    };
  }
  const { file, replace } = parsed.data;
  const name = file.name.trim().slice(0, 255) || "sales.csv";

  try {
    const result = parseSalesCsv(await file.text(), today(TIME_ZONE));
    if ("error" in result) return result;
    const { nights } = result;

    const place = await demoRestaurant();
    if (!place) return { error: "No restaurant yet." };
    const dates = nights.map((n) => n.date);

    const records = await db
      .select({
        id: serviceRecord.id,
        date: serviceRecord.date,
        serviceReport: serviceRecord.serviceReport,
        covers: serviceRecord.covers,
        reservations: serviceRecord.reservations,
        temp: serviceRecord.temp,
        condition: serviceRecord.condition,
      })
      .from(serviceRecord)
      .where(
        and(
          eq(serviceRecord.restaurantId, place.id),
          eq(serviceRecord.service, "dinner"),
          inArray(serviceRecord.date, dates),
        ),
      );
    const lines = records.length
      ? await db
          .select({
            serviceRecordId: dishSale.serviceRecordId,
            posName: dishSale.posName,
            qty: dishSale.qty,
            dishId: dishSale.dishId,
          })
          .from(dishSale)
          .where(
            inArray(
              dishSale.serviceRecordId,
              records.map((r) => r.id),
            ),
          )
      : [];
    const byDate = new Map(records.map((r) => [r.date, r]));
    const linesOf = Map.groupBy(lines, (l) => l.serviceRecordId);

    let edits = 0;
    for (const night of nights) {
      const record = byDate.get(night.date);
      if (!record) continue;
      // Kept reservations above the new covers would break
      // service_record_counts.
      if (
        night.reservations === null &&
        record.reservations !== null &&
        record.reservations > night.covers
      ) {
        const day = formatDay(night.date, { month: "short", day: "numeric" });
        return {
          error: `${day}: the file has ${night.covers} covers, fewer than the ${record.reservations} reservations entered. Lower or clear them on Sales, then import again.`,
        };
      }
      edits += editCount(
        {
          ...record,
          lines: linesOf.get(record.id) ?? [],
        },
        readReport(record.serviceReport),
        night,
      );
    }
    if (edits > 0 && !replace) return { confirm: edits };

    const [weather, active] = await Promise.all([
      actualWeather(
        place.zip,
        nights
          .filter((n) => {
            const record = byDate.get(n.date);
            return !record || record.temp === null || record.condition === null;
          })
          .map((n) => n.date),
      ),
      db
        .select({ id: dish.id, posName: dish.posName })
        .from(dish)
        .where(activeDishes(place.id)),
    ]);

    const linked = new Map(
      lines.flatMap((l) =>
        l.dishId === null
          ? []
          : [[`${l.serviceRecordId}:${l.posName.toLowerCase()}`, l.dishId]],
      ),
    );
    const dishes = new Map(active.map((d) => [d.posName.toLowerCase(), d.id]));
    const importedAt = new Date().toISOString();

    const unmatched = await db.transaction(async (tx) => {
      const saved: { id: number; date: string }[] = [];
      for (let i = 0; i < nights.length; i += CHUNK) {
        saved.push(
          ...(await tx
            .insert(serviceRecord)
            .values(
              nights.slice(i, i + CHUNK).map((n) => ({
                restaurantId: place.id,
                date: n.date,
                service: "dinner" as const,
                serviceReport: { file: name, importedAt, rows: n.rows },
                covers: n.covers,
                reservations: n.reservations,
                temp: weather.get(n.date)?.temp ?? null,
                condition: weather.get(n.date)?.condition ?? null,
              })),
            )
            .onConflictDoUpdate({
              target: [
                serviceRecord.restaurantId,
                serviceRecord.date,
                serviceRecord.service,
              ],
              set: {
                serviceReport: sql`excluded.service_report`,
                covers: sql`excluded.covers`,
                reservations: sql`coalesce(excluded.reservations, ${serviceRecord.reservations})`,
                temp: sql`coalesce(${serviceRecord.temp}, excluded.temp)`,
                condition: sql`coalesce(${serviceRecord.condition}, excluded.condition)`,
              },
            })
            .returning({ id: serviceRecord.id, date: serviceRecord.date })),
        );
      }
      const ids = new Map(saved.map((r) => [r.date, r.id]));

      await tx.delete(dishSale).where(
        inArray(
          dishSale.serviceRecordId,
          saved.map((r) => r.id),
        ),
      );
      const rows = nights.flatMap((n) => {
        const serviceRecordId = ids.get(n.date)!;
        return n.items.map(({ posName, qty }) => {
          const key = posName.toLowerCase();
          return {
            serviceRecordId,
            posName,
            qty,
            dishId:
              linked.get(`${serviceRecordId}:${key}`) ??
              dishes.get(key) ??
              null,
          };
        });
      });
      for (let i = 0; i < rows.length; i += CHUNK) {
        await tx.insert(dishSale).values(rows.slice(i, i + CHUNK));
      }
      return new Set(
        rows
          .filter((r) => r.dishId === null)
          .map((r) => r.posName.toLowerCase()),
      ).size;
    });

    // Today and Adjust read past nights for the walk-in average, and
    // Restaurant's Dishes the last night's lines under each POS name.
    revalidatePath("/restaurant/sales");
    revalidatePath("/");
    revalidatePath("/adjust");
    revalidatePath("/restaurant/dishes");
    return {
      imported: { nights: nights.length, latest: dates.at(-1)!, unmatched },
    };
  } catch (error) {
    console.error("Importing sales failed:", error);
    return { error: "Couldn't import. Try again." };
  }
}

const date = z.iso.date();

const saveSchema = z.discriminatedUnion("field", [
  z.object({ field: z.literal("covers"), date, value: count }),
  // Null clears reservations the chef entered where the POS had none.
  z.object({
    field: z.literal("reservations"),
    date,
    value: count.nullable(),
  }),
  z.object({
    field: z.literal("qty"),
    date,
    saleId: z.int().positive(),
    value: count,
  }),
]);

// Saves one number of a recorded night as the chef set it; Sales edits covers
// through walk-ins. The raw report keeps the POS's numbers. Null when saved.
export async function saveSale(
  input: z.input<typeof saveSchema>,
): Promise<{ error: string } | null> {
  const parsed = saveSchema.safeParse(input);
  if (!parsed.success) return { error: "Check the number and try again." };
  const change = parsed.data;

  try {
    const place = await demoRestaurant();
    if (!place) return { error: "No restaurant yet." };
    const [record] = await db
      .select({
        id: serviceRecord.id,
        covers: serviceRecord.covers,
        reservations: serviceRecord.reservations,
      })
      .from(serviceRecord)
      .where(
        and(
          eq(serviceRecord.restaurantId, place.id),
          eq(serviceRecord.date, change.date),
          eq(serviceRecord.service, "dinner"),
        ),
      );
    if (!record)
      return { error: "This night has no sales. Import them first." };

    if (change.field === "qty") {
      const updated = await db
        .update(dishSale)
        .set({ qty: change.value })
        .where(
          and(
            eq(dishSale.id, change.saleId),
            eq(dishSale.serviceRecordId, record.id),
          ),
        )
        .returning({ id: dishSale.id });
      if (updated.length === 0) {
        return { error: "This dish is no longer on the night. Reload." };
      }
    } else {
      // service_record_counts holds reservations within covers.
      const set =
        change.field === "covers"
          ? { covers: change.value }
          : { reservations: change.value };
      const { covers, reservations } = { ...record, ...set };
      if (reservations !== null && reservations > covers) {
        return {
          error:
            change.field === "covers"
              ? "Walk-ins can't go below 0."
              : "Reservations can't be more than covers.",
        };
      }
      await db
        .update(serviceRecord)
        .set(set)
        .where(eq(serviceRecord.id, record.id));
    }
  } catch (error) {
    console.error("Saving a sale failed:", error);
    return { error: "Couldn't save. Try again." };
  }

  revalidatePath("/restaurant/sales");
  revalidatePath("/");
  revalidatePath("/adjust");
  revalidatePath("/restaurant/dishes");
  return null;
}
