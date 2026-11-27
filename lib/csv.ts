import Papa from "papaparse";

// A row as Papaparse gives it with header: true, read from a string. A row
// with more fields than the header holds the rest in __parsed_extra; a row
// with fewer has no key for the missing ones.
export type Row = Record<string, string | string[]>;

// A CSV file's header and rows, or the reason it couldn't be read. Blank
// lines are kept as rows, so rows[i] is the row a spreadsheet shows as line
// i + 2, counting the header; callers skip them with isBlank.
export function readCsv(
  text: string,
): { headers: string[]; rows: Row[] } | { error: string } {
  const { data, errors, meta } = Papa.parse<Row>(text, { header: true });
  // Only a broken quote garbles rows. A row with more or fewer fields than
  // the header is read as it is, and a missing cell fails the caller's checks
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
  return { headers: meta.fields ?? [], rows: data };
}

// A header as the file spells it, without a byte-order mark or spaces at
// either end.
export function headerLabel(header: string) {
  return header.replace(/^\uFEFF/, "").trim();
}

// A header as callers match it: headerLabel, in lower case.
export function headerName(header: string) {
  return headerLabel(header).toLowerCase();
}

// A row with nothing in it, such as a blank line or a run of commas, which
// spreadsheets export after the data.
export function isBlank(row: Row) {
  return Object.values(row)
    .flat()
    .every((v) => v.trim() === "");
}

export function cell(row: Row, header: string | undefined) {
  const value = header === undefined ? undefined : row[header];
  return typeof value === "string" ? value.trim() : "";
}
