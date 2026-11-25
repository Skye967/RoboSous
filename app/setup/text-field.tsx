"use client";

import { useRef, useState } from "react";
import { cn } from "cn";
import { errorText, overline, textInput } from "@/app/(tabs)/shared";

type Result = { error: string } | null;

// A text field saved on blur or Enter when its trimmed value differs from the
// last one sent; after a failed save the next commit sends again. A value
// that fails check isn't sent; a failed save keeps the typed text with the
// error beside it. The check's message shows over a save's until a valid
// commit, so a late save can neither clear it nor be lost behind it.
export function TextField({
  id,
  label,
  saved,
  invalid,
  check,
  onSave,
  ...input
}: {
  id: string;
  label: string;
  saved: string;
  invalid: string;
  check: (value: string) => boolean;
  onSave: (value: string) => Promise<Result>;
} & Pick<
  React.ComponentProps<"input">,
  "maxLength" | "inputMode" | "autoComplete"
>) {
  const [value, setValue] = useState(saved);
  // 0 while the last commit passed check, else how many in a row failed it.
  // Keys the alert, so each invalid commit is read out again, not only the
  // first.
  const [invalidAt, setInvalidAt] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const error = invalidAt ? invalid : saveError;
  // The latest save, so an earlier one that returns late can't set or clear
  // its message.
  const saves = useRef(0);
  // The value last sent, or loaded; null after a failed save. Compared
  // instead of saved, which lags until the save's re-render arrives, so
  // Enter then blur sends once and putting back the old value while a save
  // is under way sends it too.
  const sent = useRef<string | null>(saved);

  function commit() {
    const trimmed = value.trim();
    if (!check(trimmed)) {
      setInvalidAt((n) => n + 1);
      return;
    }
    setInvalidAt(0);
    setValue(trimmed);
    if (trimmed === sent.current) return;
    const at = ++saves.current;
    sent.current = trimmed;
    setSaveError(null);
    onSave(trimmed).then((result) => {
      if (result && sent.current === trimmed) sent.current = null;
      if (saves.current === at) setSaveError(result?.error ?? null);
    });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        commit();
      }}
      className="flex flex-col gap-1.5"
    >
      <label htmlFor={id} className={overline}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onBlur={commit}
        // Only a value that fails check is invalid; a failed save's message
        // describes the field without marking it so.
        aria-invalid={invalidAt > 0 || undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={cn(textInput, "aria-invalid:border-primary")}
        {...input}
      />
      {error && (
        <p
          key={invalidAt}
          id={`${id}-error`}
          role="alert"
          className={errorText}
        >
          {error}
        </p>
      )}
    </form>
  );
}
