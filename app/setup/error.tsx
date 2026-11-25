"use client";

import TabError from "@/app/(tabs)/error";
import { pane } from "./shared";

// The tabs' error screen, padded as Setup's screens are.
export default function SetupError({ retry }: { retry: () => void }) {
  return (
    <div className={pane}>
      <TabError retry={retry} />
    </div>
  );
}
