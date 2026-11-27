"use client";

import { useId } from "react";
import { cn } from "cn";
import { caption, errorText } from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";

// The card that asks before a change with a side effect. Its title is
// announced when it appears; both buttons wait while the change saves.
export function ConfirmPanel({
  title,
  children,
  confirm,
  cancel,
  onConfirm,
  onCancel,
  pending,
  error,
  className,
}: {
  title: string;
  children: React.ReactNode;
  confirm: string;
  cancel: string;
  onConfirm: () => void;
  onCancel: () => void;
  pending: boolean;
  error: string | null;
  className?: string;
}) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "flex flex-col gap-2.5 rounded-2xl border-[1.5px] border-primary bg-primary-tint px-4 py-3.5",
        className,
      )}
    >
      <div>
        <p
          id={titleId}
          role="status"
          className="font-semibold text-primary-text-strong"
        >
          {title}
        </p>
        <p className={cn(caption, "text-foreground")}>{children}</p>
      </div>
      <div className="flex gap-2">
        <Button
          size="cta"
          className="flex-1"
          disabled={pending}
          onClick={onConfirm}
        >
          {confirm}
        </Button>
        <Button
          variant="outline"
          size="cta"
          className="flex-1 border-[1.5px] bg-card"
          disabled={pending}
          onClick={onCancel}
        >
          {cancel}
        </Button>
      </div>
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
    </section>
  );
}
