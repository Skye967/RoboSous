"use client";

import { caption } from "@/app/(tabs)/shared";
import { Switch } from "@/components/ui/switch";

// A labelled on/off row, saved by onChange.
export function Toggle({
  id,
  label,
  help,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  help: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-t pt-4">
      <div>
        <p id={id} className="text-[17px] leading-[22px] font-semibold">
          {label}
        </p>
        <p className={caption}>{help}</p>
      </div>
      <Switch
        aria-labelledby={id}
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  );
}
