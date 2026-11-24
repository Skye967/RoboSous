import Papa from "papaparse";
import { z } from "zod";

// A POS sales export, one or many nights in one file. Each row is one item
// line: date, item, qty, plus the night's covers and, when the POS has them,
// its reservations, repeated on every line of the night. Columns are found by
// header, ignoring case and spaces at either end; any others are kept in the
// raw report and otherwise ignored.

// The oldest night an import takes: Open-Meteo's archive starts in 1940, and
// actualWeather fetches one range across every night, so one older date would
// cost the whole import its weather.
const OLDEST = "1940-01-01";

// The largest file an import takes, in bytes. The file goes to the Server
// Action as a multipart part, and Server Actions take a 1 MB request body,
// which leaves room for the framing around it.
export const MAX_CSV_BYTES = 900_000;

// Counts stay well inside Postgres's integer, as saveTonight's do.
const MAX_COUNT = 9999;
export const count = z.int().min(0).max(MAX_COUNT);

const isoDay = z.iso.date();

// A count as a file writes it: digits, maybe with a zero decimal ("12.0"),
// and not the hex or exponent forms Number() also reads. NaN otherwise.
function wholeNumber(text: string) {
  return /^\d+(\.0+)?$/.test(text) ? Number(text) : NaN;
}

// A row as Papaparse gives it with header: true. A row with more fields than
// the header holds the rest in __parsed_extra; a row with fewer has no key
// for the missing ones.
const rowSchema = z.record(
  z.string(),
  z.union([z.string(), z.array(z.string())]),
);
type Row = z.infer<typeof rowSchema>;

// What service_report holds: the night's rows exactly as the file had them,
// with the file's name and when it was imported. Never edited, so the POS's
// numbers are worked out from it whenever they are needed.
const reportSchema = z.object({
  file: z.string(),
  importedAt: z.iso.datetime(),
  rows: z.array(rowSchema).min(1),
});
export type Report = z.infer<typeof reportSchema>;

export type PosNumbers = {
  covers: number;
  // Null when the POS didn't report them.
  reservations: number | null;
  // Each POS name as first spelled, with its qty summed over lines that
  // repeat it ignoring case.
  items: { posName: string; qty: number }[];
};

export type ParsedNight = PosNumbers & { date: string; rows: Row[] };

type Columns = Record<"date" | "item" | "qty" | "covers", string> & {
  reservations?: string;
};

const REQUIRED = ["date", "item", "qty", "covers"] as const;

// Each wanted column's header as the file spells it.
function findColumns(headers: string[]): Columns | string {
  const names = headers.map((h) =>
    h
      .replace(/^\uFEFF/, "")
      .trim()
      .toLowerCase(),
  );
  const byName = new Map(names.map((name, i) => [name, headers[i]]));
  const twice = [...REQUIRED, "reservations"].find(
    (name) => names.indexOf(name) !== names.lastIndexOf(name),
  );
  // Refused, so the import and readReport, which sees the headers in another
  // order, can't read different columns.
  if (twice) return `The file has two ${twice} columns.`;
  const missing = REQUIRED.filter((name) => !byName.has(name));
  if (missing.length > 0) {
    return `The file needs ${missing.join(", ")} column${missing.length > 1 ? "s" : ""}.`;
  }
  return {
    date: byName.get("date")!,
    item: byName.get("item")!,
    qty: byName.get("qty")!,
    covers: byName.get("covers")!,
    reservations: byName.get("reservations"),
  };
}

// A row with nothing in it, such as a blank line or a run of commas, which
// spreadsheets export after the data.
function isBlank(row: Row) {
  return Object.values(row)
    .flat()
    .every((v) => v.trim() === "");
}

function cell(row: Row, header: string | undefined) {
  const value = header === undefined ? undefined : row[header];
  return typeof value === "string" ? value.trim() : "";
}

// yyyy-mm-dd, or m/d/yyyy as spreadsheets write it; null when neither, or not
// a real day.
function isoDate(value: string): string | null {
  const us = value.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  const iso = us
    ? `${us[3]}-${us[1].padStart(2, "0")}-${us[2].padStart(2, "0")}`
    : value;
  return isoDay.safeParse(iso).success ? iso : null;
}

// The one value a night's rows give a column, blank cells left out. Null when
// every cell is blank; an error when two rows disagree.
function nightValue(
  rows: { row: Row; line: number }[],
  header: string | undefined,
  name: string,
): number | null | string {
  let value: number | null = null;
  for (const { row, line } of rows) {
    const text = cell(row, header);
    if (text === "") continue;
    const parsed = count.safeParse(wholeNumber(text));
    if (!parsed.success)
      return `Row ${line}: ${name} must be a whole number from 0 to ${MAX_COUNT}.`;
    if (value !== null && parsed.data !== value) {
      return `Row ${line}: ${name} differs from earlier rows of the same night.`;
    }
    value = parsed.data;
  }
  return value;
}

// One night's covers, reservations and summed items, or an error naming the
// row. line is each row's number as a spreadsheet shows it, counting the
// header.
function nightNumbers(
  rows: { row: Row; line: number }[],
  columns: Columns,
): PosNumbers | string {
  const covers = nightValue(rows, columns.covers, "Covers");
  if (typeof covers === "string") return covers;
  if (covers === null) return `Row ${rows[0].line}: the night has no covers.`;
  const reservations = nightValue(rows, columns.reservations, "Reservations");
  if (typeof reservations === "string") return reservations;
  if (reservations !== null && reservations > covers) {
    return `Row ${rows[0].line}: reservations are more than covers.`;
  }

  const items = new Map<string, { posName: string; qty: number }>();
  for (const { row, line } of rows) {
    const posName = cell(row, columns.item);
    if (posName === "") return `Row ${line}: the item is blank.`;
    const qty = count.safeParse(wholeNumber(cell(row, columns.qty)));
    if (!qty.success)
      return `Row ${line}: qty must be a whole number from 0 to ${MAX_COUNT}.`;
    const key = posName.toLowerCase();
    const item = items.get(key);
    const sum = (item?.qty ?? 0) + qty.data;
    if (sum > MAX_COUNT) {
      return `Row ${line}: ${posName} sold more than ${MAX_COUNT}.`;
    }
    items.set(key, { posName: item?.posName ?? posName, qty: sum });
  }
  return { covers, reservations, items: [...items.values()] };
}

// Reads a POS export into its nights, oldest first, or the first problem
// found. today is yyyy-mm-dd in the restaurant's time zone; a night after it
// hasn't happened, so it is refused.
export function parseSalesCsv(
  text: string,
  today: string,
): { nights: ParsedNight[] } | { error: string } {
  // Blank lines are kept as rows and skipped below, so each row's index
  // matches the row a spreadsheet shows.
  const { data, errors, meta } = Papa.parse<unknown>(text, { header: true });
  // Only a broken quote garbles rows. A row with more or fewer fields than
  // the header is read as it is, and a missing cell fails the checks below
  // when it matters.
  const problem = errors.find((e) => e.type === "Quotes");
  if (problem) {
    return {
      error:
        problem.row === undefined
          ? `The file couldn't be read: ${problem.message}.`
          : // A quote error's row counts the header, unlike the data rows.
            `Row ${problem.row + 1}: ${problem.message}.`,
    };
  }
  const rows = z.array(rowSchema).safeParse(data);
  if (!rows.success) return { error: "The file couldn't be read." };
  const columns = findColumns(meta.fields ?? []);
  if (typeof columns === "string") return { error: columns };

  const byDate = new Map<string, { row: Row; line: number }[]>();
  for (const [i, row] of rows.data.entries()) {
    const line = i + 2;
    if (isBlank(row)) continue;
    const date = isoDate(cell(row, columns.date));
    if (date === null) {
      return { error: `Row ${line}: the date isn't yyyy-mm-dd or m/d/yyyy.` };
    }
    if (date > today)
      return { error: `Row ${line}: ${date} hasn't happened yet.` };
    if (date < OLDEST)
      return { error: `Row ${line}: ${date} is too long ago.` };
    const night = byDate.get(date);
    if (night) night.push({ row, line });
    else byDate.set(date, [{ row, line }]);
  }

  if (byDate.size === 0) return { error: "The file has no sales rows." };

  const nights: ParsedNight[] = [];
  for (const [date, night] of [...byDate].sort(([a], [b]) =>
    a < b ? -1 : 1,
  )) {
    const numbers = nightNumbers(night, columns);
    if (typeof numbers === "string") return { error: numbers };
    nights.push({ date, rows: night.map((n) => n.row), ...numbers });
  }
  return { nights };
}

// The stored report with the POS's numbers worked out from its rows, the same
// way the import read them. Null for a report in another shape.
export function readReport(
  report: unknown,
): (Omit<Report, "rows"> & PosNumbers) | null {
  const parsed = reportSchema.safeParse(report);
  if (!parsed.success) return null;
  const { rows, ...rest } = parsed.data;
  // Every row's headers, since a short row lacks the keys after its last
  // field.
  const columns = findColumns([...new Set(rows.flatMap(Object.keys))]);
  if (typeof columns === "string") return null;
  const numbers = nightNumbers(
    rows.map((row, i) => ({ row, line: i + 2 })),
    columns,
  );
  return typeof numbers === "string" ? null : { ...rest, ...numbers };
}

// What the POS sold of each name, keyed ignoring case, as the import sums
// and matches them.
export function soldByName(pos: PosNumbers | null) {
  return new Map(pos?.items.map((i) => [i.posName.toLowerCase(), i.qty]));
}

// How many of the chef's numbers on a night a re-import would change: numbers
// that differ from the POS's in the stored report (pos), or reservations
// entered where it had none, and that the new file (next) sets differently. A
// dish line the new file lacks is dropped, so an edited one counts.
// Reservations count only when the new file has them, since otherwise the
// import keeps them. A report readReport can't read has no POS numbers to
// compare, so it counts none.
export function editCount(
  record: {
    covers: number;
    reservations: number | null;
    lines: { posName: string; qty: number }[];
  },
  pos: PosNumbers | null,
  next: PosNumbers,
): number {
  if (pos === null) return 0;
  const was = soldByName(pos);
  const will = soldByName(next);
  const key = (posName: string) => posName.toLowerCase();
  return (
    Number(record.covers !== pos.covers && record.covers !== next.covers) +
    Number(
      next.reservations !== null &&
        record.reservations !== pos.reservations &&
        record.reservations !== next.reservations,
    ) +
    record.lines.filter(
      (l) =>
        was.get(key(l.posName)) !== l.qty && will.get(key(l.posName)) !== l.qty,
    ).length
  );
}
