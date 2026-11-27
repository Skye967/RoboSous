"use client";

import { useLayoutEffect, useState } from "react";
import { cn } from "cn";
import {
  CsvPicker,
  caption,
  errorText,
  overline,
  pill,
  resetButton,
  section,
  stickyFooter,
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import { type Row, headerLabel, readCsv } from "@/lib/csv";
import {
  COLUMNS,
  type GuideColumns,
  fileProblem,
  guessColumns,
  readGuideRows,
} from "@/lib/guide-import";
import type { GuideItem } from "@/lib/order";
import { ImportReview } from "./import-review";

// Far above any order guide's CSV; it keeps a wrong file from tying up the
// phone while it is read.
const MAX_FILE_BYTES = 1_000_000;

type Picked = {
  file: string;
  headers: string[];
  rows: Row[];
  // The header picked for each column; par's null is no par column, and
  // undefined is not picked yet.
  columns: Partial<GuideColumns>;
  // The file's items once the columns are confirmed, shown for review.
  items?: Omit<GuideItem, "id">[];
};

// The CSV import: the chef picks a file, confirms which of its columns is
// which, then reviews the changes (ImportReview) and saves them.
export function ImportFlow({ guide }: { guide: GuideItem[] }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Next can keep this screen's state when the chef leaves it, so it starts
  // again from the file on leaving.
  useLayoutEffect(
    () => () => {
      setPicked(null);
      setError(null);
    },
    [],
  );

  async function choose(file: File) {
    setError(null);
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
      file: file.name,
      ...csv,
      // A file with no par column is read without one unless the chef picks
      // one.
      columns: { par: null, ...guess },
    });
  }

  if (picked?.items) {
    return (
      <ImportReview
        fileName={picked.file}
        guide={guide}
        items={picked.items}
        onBack={() => setPicked({ ...picked, items: undefined })}
      />
    );
  }

  if (!picked) {
    return (
      <>
        <header className="flex flex-col gap-1">
          <p className={cn(overline, "text-primary-text")}>Import</p>
          <h1 className="font-heading text-3xl font-semibold tracking-tight">
            Import order guide
          </h1>
          <p className={cn(caption, "pt-1")}>
            A CSV of your order guide, one row per item, with its name, vendor
            and unit, and its par if you keep one. Your pars stay the same.
          </p>
        </header>
        <CsvPicker
          label="Choose CSV file"
          onFile={(file) => void choose(file)}
        />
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
    const read = readGuideRows(picked.rows, columns);
    if ("error" in read) {
      setError(read.error);
      return;
    }
    setError(null);
    setPicked({ ...picked, items: read.items });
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
          <div className="flex flex-wrap gap-1.5">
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
