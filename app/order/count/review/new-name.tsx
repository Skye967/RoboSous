"use client";

import { type TransitionStartFunction, useState, useTransition } from "react";
import { errorText, resetButton } from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import { unitWord } from "@/lib/order";
import {
  type Invalid,
  ItemFields,
  changed,
  checked,
  initialFields,
} from "../../guide/item-fields";
import { addToGuide, removeLine } from "../actions";
import { shownQuantity } from "./quantity";
import type { Line } from "./review";
import { ReviewSheet, SAVE_FAILED, SheetHeading } from "./sheet";

type Result = Awaited<ReturnType<typeof addToGuide>>;

// The sheet for a name read off the count sheet that isn't in the order
// guide: Add to order guide (the item as it should be saved), Pick item, the
// guide item it was misread from, or Remove, for a line that isn't an item.
export function NewNameSheet({
  date,
  line,
  vendors,
  open,
  onOpenChange,
  onPickItem,
}: {
  date: string;
  line: Line | null;
  vendors: string[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onPickItem: (line: Line) => void;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <ReviewSheet open={open} busy={pending} onOpenChange={onOpenChange}>
      {line && (
        // Keyed so another line's sheet starts from that line.
        <NewNameForm
          key={line.id}
          date={date}
          line={line}
          vendors={vendors}
          pending={pending}
          startTransition={startTransition}
          onDone={() => onOpenChange(false)}
          onPickItem={() => onPickItem(line)}
        />
      )}
    </ReviewSheet>
  );
}

function NewNameForm({
  date,
  line,
  vendors,
  pending,
  startTransition,
  onDone,
  onPickItem,
}: {
  date: string;
  line: Line;
  vendors: string[];
  pending: boolean;
  startTransition: TransitionStartFunction;
  onDone: () => void;
  onPickItem: () => void;
}) {
  // A line read with no unit is saved as "each" (readSheet), which the chef
  // picks a unit for rather than takes as read.
  const [fields, setFields] = useState(() =>
    initialFields(
      { name: line.name, unit: line.unit === "each" ? null : line.unit },
      vendors,
    ),
  );
  // Messages for fields whose value is wrong; a failed save's is apart.
  const [invalid, setInvalid] = useState<Invalid>({});
  const [error, setError] = useState<string | null>(null);

  function run(send: () => Promise<Result>) {
    setError(null);
    startTransition(async () => {
      let result: Result;
      try {
        result = await send();
      } catch {
        // The request itself failed, such as on a dropped connection.
        result = SAVE_FAILED;
      }
      if (!result) onDone();
      else if ("field" in result && result.field === "name") {
        setInvalid({ name: result.error });
      } else setError(result.error);
    });
  }

  function add() {
    const { invalid, item } = checked(fields);
    setInvalid(invalid);
    if (item) run(() => addToGuide({ date, lineId: line.id, ...item }));
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
      className="flex flex-col gap-3.5"
    >
      <SheetHeading
        over={`New item · counted ${shownQuantity(line.quantity)} ${unitWord(line.unit, line.quantity)}`}
        title="Add it to your order guide?"
      />
      <ItemFields
        fields={fields}
        invalid={invalid}
        vendors={vendors}
        onChange={(change) => {
          const [f, i] = changed(fields, invalid, change);
          setFields(f);
          setInvalid(i);
        }}
        box="flex flex-col gap-2.5"
      />
      {error && (
        <p role="alert" className={errorText}>
          {error}
        </p>
      )}
      <Button type="submit" size="cta" disabled={pending}>
        Add to order guide
      </Button>
      <div className="flex justify-center gap-6">
        <button
          type="button"
          className={resetButton}
          disabled={pending}
          onClick={onPickItem}
        >
          Pick item
        </button>
        <button
          type="button"
          className={resetButton}
          disabled={pending}
          onClick={() => run(() => removeLine({ date, lineId: line.id }))}
        >
          Remove
        </button>
      </div>
    </form>
  );
}
