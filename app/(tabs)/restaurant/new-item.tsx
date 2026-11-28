"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { errorText, resetButton } from "@/app/(tabs)/shared";
import { send } from "./shared";

// A list's "+ New": adds an item with create, a Server Action, and opens it
// at hrefPrefix followed by its id; the button stays disabled until it shows.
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
    <div className="flex flex-col items-end">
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
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
    </div>
  );
}
