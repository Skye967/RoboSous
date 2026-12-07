"use client";

import { useLayoutEffect, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { cn } from "cn";
import {
  backTo,
  errorText,
  section,
  smallCaption,
  stickyFooter,
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import type { GuideItem } from "@/lib/order";
import { deleteGuideItem, saveGuideItem } from "./actions";
import {
  type Invalid,
  ItemFields,
  changed,
  checked,
  initialFields,
} from "./item-fields";

type Result = Awaited<ReturnType<typeof saveGuideItem>>;

// Add item, or Edit item when given one. Saved by Save item, which steps back
// to the guide; deleting asks first.
export function ItemForm({
  item,
  vendors,
}: {
  item?: GuideItem;
  vendors: string[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  const initial = initialFields(item, vendors);
  const [fields, setFields] = useState(initial);
  // Messages for fields whose value is wrong; the save's own error is apart.
  const [invalid, setInvalid] = useState<Invalid>({});
  // A field's message goes once the chef changes that field.
  const set = (change: Partial<typeof initial>) => {
    const [f, i] = changed(fields, invalid, change);
    setFields(f);
    setInvalid(i);
  };
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  // Set once a save or delete succeeds, so the buttons stay off while the
  // guide loads.
  const [done, setDone] = useState(false);

  // Next can keep this form's state when the chef leaves it, so it is put
  // back as loaded on leaving: Add item opens empty again, and Delete's
  // question is closed.
  useLayoutEffect(
    () => () => {
      setFields(initial);
      setInvalid({});
      setError(null);
      setConfirming(false);
      setDone(false);
    },
    // initial is fixed for this form: the page keys it on what it loads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // Runs a save or delete; a successful save steps back to the guide, and a
  // delete redirects there from the server. failed is the message when the
  // request itself fails.
  function run(send: () => Promise<Result>, failed: string) {
    const path = window.location.pathname;
    setError(null);
    startTransition(async () => {
      let result: Result;
      try {
        result = await send();
      } catch (error) {
        // Next rejects the call with its redirect signal, which it must
        // handle itself.
        unstable_rethrow(error);
        // The request itself failed, such as on a dropped connection or
        // after a deploy replaced the action; the edits stay on screen.
        result = { error: failed };
      }
      // The chef may have left while it saved; the save still counts, but
      // neither the error nor the step back applies.
      if (window.location.pathname !== path) return;
      if (!result) {
        setDone(true);
        backTo(router, "/order/guide");
      } else if (result.field === "name") {
        setInvalid({ name: result.error });
      } else {
        setError(result.error);
      }
    });
  }

  function save() {
    const { invalid, item: saving } = checked(fields);
    setInvalid(invalid);
    if (!saving) return;
    run(
      () => saveGuideItem({ id: item?.id, ...saving }),
      "Couldn't save. Try again.",
    );
  }

  return (
    // Submitted from onSubmit, not a function `action`: React resets a form
    // after a function action, which would clear the radios when a save
    // returns an error.
    <form
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      className="flex flex-1 flex-col gap-3"
    >
      <ItemFields
        fields={fields}
        invalid={invalid}
        vendors={vendors}
        onChange={set}
      />

      {item &&
        (confirming ? (
          <section
            aria-label="Delete item"
            className={cn(section, "border-destructive")}
          >
            <p className="text-[15px] font-semibold">Delete {item.name}?</p>
            <p className={smallCaption}>
              It&apos;s removed from your order guide for good. Past counts and
              order lists keep its name.
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="cta"
                className="flex-1 border-[1.5px] bg-card"
                onClick={() => setConfirming(false)}
              >
                Keep
              </Button>
              <Button
                size="cta"
                className="flex-1 bg-destructive hover:bg-destructive"
                disabled={pending || done}
                onClick={() =>
                  run(
                    () => deleteGuideItem({ id: item.id }),
                    "Couldn't delete. Try again.",
                  )
                }
              >
                Delete
              </Button>
            </div>
          </section>
        ) : (
          <Button
            variant="outline"
            size="cta"
            className="border-[1.5px] bg-card text-destructive hover:text-destructive"
            onClick={() => setConfirming(true)}
          >
            Delete item
          </Button>
        ))}

      <div className={stickyFooter}>
        {error && (
          <p role="alert" className={cn(errorText, "mb-2")}>
            {error}
          </p>
        )}
        <Button type="submit" size="cta" disabled={pending || done}>
          Save item
        </Button>
      </div>
    </form>
  );
}
