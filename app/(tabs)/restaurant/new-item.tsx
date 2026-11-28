"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { errorText, resetButton } from "@/app/(tabs)/shared";
import { send } from "./shared";

// A list's "+ New": adds an item with create, a Server Action, and opens it
// at hrefPrefix followed by its id; the button stays disabled until it shows.
// The button and its error are siblings for `ItemList`'s bar, a wrapping flex
// row, where the error takes a line of its own.
export function NewItem({
  create,
  hrefPrefix,
}: {
  create: () => Promise<{ id: number } | { error: string }>;
  hrefPrefix: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          setError(null);
          startTransition(async () => {
            const result = await send(create(), "Couldn't add it. Try again.");
            if ("error" in result) setError(result.error);
            else router.push(`${hrefPrefix}${result.id}`);
          });
        }}
        className={cn(resetButton, "px-1 disabled:opacity-50")}
      >
        + New
      </button>
      {error && (
        <p role="alert" className={cn(errorText, "basis-full text-right")}>
          {error}
        </p>
      )}
    </>
  );
}
