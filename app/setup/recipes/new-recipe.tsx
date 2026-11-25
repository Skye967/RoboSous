"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { errorText, resetButton } from "@/app/(tabs)/shared";
import { createRecipe } from "./actions";

// Adds a recipe and opens it; the button stays disabled until it shows.
export function NewRecipe() {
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
            const result = await createRecipe().catch(() => ({
              error: "Couldn't add it. Try again.",
            }));
            if ("error" in result) setError(result.error);
            else router.push(`/setup/recipes?recipe=${result.id}`);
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
