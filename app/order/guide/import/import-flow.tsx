"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import {
  FilePicker,
  caption,
  errorText,
  overline,
  pill,
  pillRow,
  resetButton,
  section,
  stickyFooter,
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import { type Row, headerLabel, readCsv } from "@/lib/csv";
import {
  COLUMNS,
  type GuideColumns,
  type LeftOut,
  fileProblem,
  guessColumns,
  guidePageItems,
  readGuideRows,
} from "@/lib/guide-import";
import type { GuideItem } from "@/lib/order";
import { prepare } from "../../page-file";
import { ReadingProgress } from "../../reading-progress";
import { readGuide } from "../actions";
import { ImportReview } from "./import-review";

// Far above any order guide's CSV; it keeps a wrong CSV from tying up the
// phone while it is read. A PDF or photo is held to MAX_PAGE_BYTES instead.
const MAX_FILE_BYTES = 1_000_000;

// How far the import has got: a PDF or photo being read by the model, a CSV
// (by file name) with its header and rows, or a PDF or photo read into
// items.
type Picked =
  | { kind: "reading" }
  | {
      kind: "csv";
      file: string;
      headers: string[];
      rows: Row[];
      // The header picked for each column; par's null is no par column, and
      // undefined is not picked yet.
      columns: Partial<GuideColumns>;
      // The file's items once its columns are confirmed, shown for review.
      items?: Omit<GuideItem, "id">[];
    }
  | {
      kind: "read";
      file: string;
      items: Omit<GuideItem, "id">[];
      // The rows that couldn't be imported.
      leftOut: LeftOut[];
    };

const UNREAD = "Couldn't read the file. Try again.";

const CSV_TYPES = ["text/csv", "text/comma-separated-values"];

// Some pickers type a CSV as a spreadsheet, so its name counts too.
function isCsvFile(file: File) {
  return CSV_TYPES.includes(file.type) || /\.csv$/i.test(file.name);
}

// The import: the chef picks a CSV, a PDF or a photo of the order guide. A
// CSV's columns are confirmed by the chef; a PDF or photo is read by the
// model (readGuide). Then the chef reviews the changes (ImportReview) and
// saves them.
export function ImportFlow({ guide }: { guide: GuideItem[] }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Next can keep this screen's state when the chef leaves it, so it starts
  // again from the file on leaving. A read still running is kept, so it
  // can't be started twice, and its review is there on return; if Next drops
  // the screen meanwhile, the read is lost and the chef picks the file again.
  useLayoutEffect(
    () => () => {
      setPicked((picked) => (picked?.kind === "reading" ? picked : null));
      setError(null);
    },
    [],
  );

  // Not awaited inside a transition: a tab tapped while an async transition
  // is pending joins it and waits, so the chef couldn't leave until the read
  // was done.
  // Reading starts before the photo is redrawn, so the picker is off while
  // it is.
  async function read(file: File) {
    setPicked({ kind: "reading" });
    const page = await prepare(
      file,
      "Only a CSV, a PDF or a photo can be imported.",
    );
    if (typeof page === "string") {
      setPicked(null);
      setError(page);
      return;
    }
    const form = new FormData();
    form.set("file", page);
    let result: Awaited<ReturnType<typeof readGuide>>;
    try {
      result = await readGuide(form);
    } catch {
      // The request itself failed, such as on a dropped connection or after
      // a deploy replaced the action.
      result = { error: UNREAD };
    }
    const items =
      "error" in result ? result : guidePageItems(result.rows, guide);
    if ("error" in items) {
      setPicked(null);
      setError(items.error);
    } else {
      setPicked({ kind: "read", file: file.name, ...items });
    }
  }

  async function choose(file: File) {
    setError(null);
    if (!isCsvFile(file)) {
      await read(file);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("That file is too big to import.");
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setError("That file couldn't be read. Try again.");
      return;
    }
    const csv = readCsv(text);
    const problem =
      "error" in csv ? csv.error : fileProblem(csv.headers, csv.rows);
    if ("error" in csv || problem !== null) {
      setError(problem);
      return;
    }
    const guess = guessColumns(csv.headers);
    setPicked({
      kind: "csv",
      file: file.name,
      ...csv,
      // A file with no par column is read without one unless the chef picks
      // one.
      columns: { par: null, ...guess },
    });
  }

  if (picked?.kind === "read") {
    return (
      <ImportReview
        fileName={picked.file}
        guide={guide}
        items={picked.items}
        leftOut={picked.leftOut}
        backLabel="Choose another file"
        onBack={() => setPicked(null)}
      />
    );
  }

  if (picked?.kind === "csv" && picked.items) {
    return (
      <ImportReview
        fileName={picked.file}
        guide={guide}
        items={picked.items}
        leftOut={[]}
        backLabel="Match columns again"
        onBack={() => setPicked({ ...picked, items: undefined })}
      />
    );
  }

  if (picked?.kind !== "csv") {
    const reading = picked?.kind === "reading";
    return (
      <>
        <header className="flex flex-col gap-1">
          <p className={cn(overline, "text-primary-text")}>Import</p>
          <h1 className="font-heading text-3xl font-semibold tracking-tight">
            Import order guide
          </h1>
          <p className={cn(caption, "pt-1")}>
            A CSV, PDF or photo of your order guide, with each item&apos;s name,
            vendor and unit, and its par if you keep one. Your pars stay the
            same.
          </p>
        </header>
        <FilePicker
          label="Choose file"
          accept={[".csv", ...CSV_TYPES, "application/pdf", "image/*"].join(
            ",",
          )}
          disabled={reading}
          onFile={(file) => void choose(file)}
        />
        {reading && (
          <ReadingProgress status="Reading your order guide">
            Usually takes under a minute, longer for a long guide.
          </ReadingProgress>
        )}
        {error && (
          <p role="alert" className={errorText}>
            {error}
          </p>
        )}
      </>
    );
  }

  const { columns, headers } = picked;
  const pick = (key: keyof GuideColumns, header: string | null) => {
    setError(null);
    setPicked({ ...picked, columns: { ...columns, [key]: header } });
  };
  const next = () => {
    const rows = readGuideRows(picked.rows, columns);
    if ("error" in rows) {
      setError(rows.error);
      return;
    }
    setError(null);
    setPicked({ ...picked, items: rows.items });
  };

  return (
    <>
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "truncate text-primary-text")}>
          Import · {picked.file}
        </p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Match columns
        </h1>
        <p className={cn(caption, "pt-1")}>
          Pick the column in your file for each one.
        </p>
      </header>

      {COLUMNS.map(({ key, label }) => (
        <fieldset key={key} className={section}>
          {/* Floated, the legend leaves the fieldset's border, where it is
              drawn otherwise. */}
          <legend className="float-left text-[15px] font-semibold">
            {label}
          </legend>
          <div className={pillRow}>
            {headers.map((header, i) => (
              <label key={header} className={pill}>
                <input
                  type="radio"
                  name={key}
                  checked={columns[key] === header}
                  onChange={() => pick(key, header)}
                  className="sr-only"
                />
                {headerLabel(header) || `Column ${i + 1}`}
              </label>
            ))}
            {key === "par" && (
              <label className={pill}>
                <input
                  type="radio"
                  name={key}
                  checked={columns.par === null}
                  onChange={() => pick("par", null)}
                  className="sr-only"
                />
                No par column
              </label>
            )}
          </div>
        </fieldset>
      ))}

      <button
        type="button"
        onClick={() => {
          setPicked(null);
          setError(null);
        }}
        className={cn(resetButton, "self-start")}
      >
        Choose another file
      </button>

      <div className={stickyFooter}>
        {error && (
          <p role="alert" className={cn(errorText, "mb-2")}>
            {error}
          </p>
        )}
        <Button size="cta" onClick={next}>
          Continue
        </Button>
      </div>
    </>
  );
}
