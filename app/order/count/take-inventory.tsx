"use client";

import {
  type Ref,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import {
  CameraIcon,
  FileUpIcon,
  PlusIcon,
  RotateCwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import {
  caption,
  errorText,
  overline,
  section,
  smallCaption,
  stickyFooter,
  tapTarget,
} from "@/app/(tabs)/shared";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { unreadPages } from "@/lib/order";
import { isPdfFile, prepare } from "../page-file";
import { addPage, readSheet, removePage, retakePage } from "./actions";
import { PageImage, PdfMark, isPdfPage } from "./page-image";
import { CouldntRead, Reading } from "./read-sheet";

type Result = Awaited<ReturnType<typeof removePage>>;

// A page picked on the phone and not saved yet: its file as it will be sent
// once prepare() is done with it, or why it can't be.
type Unsaved = { id: string; pdf: boolean; file: Promise<File | string> };

const choiceButton =
  "flex min-h-[88px] w-full cursor-pointer items-center gap-3.5 rounded-2xl border-[1.5px] bg-card p-4 text-left has-focus-visible:ring-3 has-focus-visible:ring-ring/50";
const tile =
  "relative flex h-[124px] w-24 items-center justify-center overflow-hidden rounded-md border bg-card shadow-sm";
const tileButton = cn(
  tile,
  "outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
);
const sheetButton =
  "flex min-h-14 items-center gap-3 rounded-xl border-[1.5px] bg-card px-4 text-[17px] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function pageForm(date: string, id: string, file: File, old?: string) {
  const form = new FormData();
  form.set("date", date);
  form.set("id", id);
  form.set("file", file);
  if (old) form.set("old", old);
  return form;
}

const NOT_A_PAGE = "Only a photo or a PDF can be added.";
const UNSENT = { error: "Couldn't add the page. Try again." };
const UNREAD = { error: "Couldn't read the sheet. Try again." };

// A page with no reply by then is treated as unsent, so a stalled connection
// shows Retry rather than a page that pulses until the browser gives up. The
// request itself carries on; if it saves late, the page's id keeps Retry from
// adding it twice.
const REPLY_MS = 60_000;

function inTime<T>(request: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("No reply")), REPLY_MS);
  });
  return Promise.race([request, late]).finally(() => clearTimeout(timer));
}

// Take inventory: the chef photographs or uploads the count sheet, a page
// at a time. Each page saves as soon as it's picked (addPage); one the
// connection or server fails stays here as "Didn't upload" until Retry
// saves it. Once pages are read, Review inventory opens the count's lines,
// and Read my sheet reads the pages added since (readSheet).
export function TakeInventory({
  date,
  photos,
  read: readPhotos,
  hasLines,
}: {
  date: string;
  photos: string[];
  // The saved pages already read into the count's lines.
  read: string[];
  hasLines: boolean;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  // Pages saving now, shown after the saved ones until the save ends and the
  // refreshed photos hold them.
  const [saving, addSaving] = useOptimistic(
    [] as Unsaved[],
    // A page sent again by Retry may still be here from its first send,
    // while another change is saving.
    (saving, pages: Unsaved[]) => [
      ...saving,
      ...pages.filter((page) => !saving.some((s) => s.id === page.id)),
    ],
  );
  // Saved pages being retaken or removed.
  const [busy, markBusy] = useOptimistic(
    new Set<string>(),
    (busy, url: string) => new Set(busy).add(url),
  );
  // Pages saved since photos last refreshed. React holds the refreshed photos
  // back until every save in the queue is done, so each page shows as saved
  // from its own reply; a refresh brings them all, so they're cleared then.
  const [added, setAdded] = useState<string[]>([]);
  const [shownPhotos, setShownPhotos] = useState(photos);
  if (photos !== shownPhotos) {
    setShownPhotos(photos);
    setAdded([]);
  }
  const saved = [...photos, ...added.filter((url) => !photos.includes(url))];
  // Pages that didn't save, in the order picked, kept until Retry saves them.
  const [failed, setFailed] = useState<Unsaved[]>([]);
  // A page whose save went through though its reply was lost is in photos
  // once the screen refreshes, so it leaves the failed pages rather than be
  // shown, and sent, again. The blob is named by the page's id (pathOf in
  // actions.ts).
  const held = (page: Unsaved) => saved.some((url) => url.includes(page.id));
  if (failed.some(held)) setFailed(failed.filter((page) => !held(page)));
  const [error, setError] = useState<string | null>(null);
  // The saved page the sheet (Retake / Remove) is for, kept while the sheet
  // slides away, so its title doesn't change as it closes.
  const [sheet, setSheet] = useState<{ url: string; n: number } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const retakePhoto = useRef<HTMLInputElement>(null);
  const replaceFile = useRef<HTMLInputElement>(null);
  // Each page's turn waits for the one before it, and once a page fails
  // (halted) the pages after it join it rather than save, until Retry. Next
  // sends a page's actions one at a time, but a later page's is already
  // queued by the time an earlier one fails, so the wait is here. The pages
  // save in the order picked, the sheet's order the count is read in.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const halted = useRef(false);
  const visible = useRef(false);
  // While the sheet is read, the pages being read; after, the pages tried
  // that could and couldn't be read.
  const [step, setStep] = useState<
    | null
    | { pages: number; url: string }
    | { unreadable: number[]; read: number[]; lines: number }
  >(null);

  // With cacheComponents, this screen stays mounted but hidden after the chef
  // leaves it, keeping its state. The cleanup runs as it hides, so coming
  // back never finds the page sheet open. Failed pages are kept on purpose:
  // the tip says they stay until they upload. They are lost on a reload.
  // A read's screen is kept: a running read keeps Reading, so it can't be
  // started twice, and Couldn't read stays until Retake photo or Continue
  // anyway, as its pages count as read and nothing else names them.
  useLayoutEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
      setSheetOpen(false);
    };
  }, []);

  function enqueue(work: () => Promise<void>) {
    const turn = queue.current.then(work);
    queue.current = turn;
    return turn;
  }

  // Saves pages in order. Once a page fails (halted), it and the pages after
  // it wait for Retry; a page refused for good is dropped with its message,
  // though its tile shows until the pages sent with it are done. halted is
  // read before the page's file is awaited, so a page waiting behind one
  // that fails joins it in the same turn, before Retry can be tapped.
  async function save(pages: Unsaved[]) {
    for (const [i, page] of pages.entries()) {
      if (halted.current) {
        setFailed((f) => [...f, ...pages.slice(i)]);
        return;
      }
      const file = await page.file;
      if (typeof file === "string") {
        setError(file);
        continue;
      }
      let result: Awaited<ReturnType<typeof addPage>>;
      try {
        result = await inTime(addPage(pageForm(date, page.id, file)));
      } catch {
        // The request itself failed, such as on a dropped connection, or had
        // no reply in time.
        result = UNSENT;
      }
      if ("url" in result) {
        const { url } = result;
        setAdded((added) => [...added, url]);
        continue;
      }
      setError(result.error);
      if (!result.final) {
        halted.current = true;
        setFailed((f) => [...f, ...pages.slice(i)]);
        return;
      }
    }
  }

  // Takes the page's place in the queue as it's picked, while the photo is
  // still being redrawn, so a quicker page picked after it can't go first. A
  // file that can't be added, picked while pages wait for Retry, waits with
  // them, and its message shows on Retry.
  function pick(file: File) {
    if (!halted.current) setError(null);
    const page = {
      id: crypto.randomUUID(),
      pdf: isPdfFile(file),
      file: prepare(file, NOT_A_PAGE),
    };
    startTransition(async () => {
      addSaving([page]);
      await enqueue(() => save([page]));
    });
  }

  // A page picked before Retry and still waiting in the queue joins the
  // failed pages before Retry can be tapped (save), so Retry sends it too.
  function retry() {
    const pages = failed;
    setError(null);
    setFailed([]);
    startTransition(async () => {
      addSaving(pages);
      await enqueue(async () => {
        halted.current = false;
        await save(pages);
      });
    });
  }

  // Retakes or removes a saved page, which shows as busy until it's done.
  function change(url: string, fallback: string, act: () => Promise<Result>) {
    if (!halted.current) setError(null);
    startTransition(async () => {
      markBusy(url);
      let result;
      try {
        result = await act();
      } catch {
        result = { error: fallback };
      }
      if (result) setError(result.error);
    });
  }

  function retake(file: File) {
    if (!sheet) return;
    const old = sheet.url;
    change(old, "Couldn't retake the page. Try again.", async () => {
      const page = await prepare(file, NOT_A_PAGE);
      if (typeof page === "string") return { error: page };
      return retakePage(pageForm(date, crypto.randomUUID(), page, old));
    });
  }

  function remove(url: string) {
    setSheetOpen(false);
    change(url, "Couldn't remove the page. Try again.", () =>
      removePage({ date, url }),
    );
  }

  // Reads the saved pages not read yet into the count's lines, then opens
  // the review, or shows the pages that couldn't be read. Not held to
  // REPLY_MS: reading takes as long as the model does. Not awaited inside a
  // transition either: a tab tapped while an async transition is pending
  // joins it and waits, so the chef couldn't leave until the read was done.
  async function read() {
    setError(null);
    setStep({ pages: unread.length, url: unread[0] });
    let result: Awaited<ReturnType<typeof readSheet>>;
    try {
      result = await readSheet({ date });
    } catch {
      result = UNREAD;
    }
    if ("error" in result) {
      setStep(null);
      setError(result.error);
    } else if (result.unreadable.length > 0) {
      setStep(result);
    } else if (!visible.current) {
      // The chef left while it read: the lines are saved, and rather than
      // the review opening over another tab, the pages show on return with
      // Review inventory to open them.
      setStep(null);
    } else {
      // Committed together, so Reading stays until the review shows and
      // the screen is left with no read in progress.
      startTransition(() => {
        setStep(null);
        router.push("/order/count/review");
      });
    }
  }

  const shown = saving.filter(
    (p) => !held(p) && !failed.some((f) => f.id === p.id),
  );
  const total = saved.length + shown.length + failed.length;
  const isPdf = sheet ? isPdfPage(sheet.url) : false;

  const unread = unreadPages(saved, readPhotos);
  const waiting = shown.length > 0 || failed.length > 0 || busy.size > 0;
  // Pages not read yet, saved or still on their way.
  const newPages = unread.length + shown.length + failed.length;
  const showRead = readPhotos.length === 0 || newPages > 0;
  // Review inventory is an outline button under Read my sheet while that
  // shows, else the main button.
  const reviewVariant = showRead ? "outline" : "default";
  const reviewLook =
    showRead &&
    "border-[1.5px] bg-card text-primary-text hover:text-primary-text-strong";

  if (step && "pages" in step) {
    return (
      <Reading pages={step.pages}>
        <PageImage url={step.url} />
      </Reading>
    );
  }
  if (step) {
    const first = saved[step.unreadable[0] - 1];
    return (
      <div className="flex flex-1 flex-col">
        <CouldntRead
          unreadable={step.unreadable}
          read={step.read}
          lines={step.lines}
          pdf={isPdfPage(first)}
          onRetake={() => setStep(null)}
          // Committed together, so Couldn't read stays until the review
          // shows.
          onContinue={() =>
            startTransition(() => {
              setStep(null);
              router.push("/order/count/review");
            })
          }
        >
          <PageImage url={first} />
        </CouldntRead>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-3.5">
      <header className="flex flex-col gap-1">
        <p className={cn(overline, "text-primary-text")}>Step 1 of 3</p>
        <h1 className="font-heading text-3xl font-semibold tracking-tight">
          Take inventory
        </h1>
        <p className={cn(caption, "pt-1")}>
          Count on your sheet like always, then add it here.
        </p>
      </header>

      <label className={choiceButton}>
        <span className="flex size-[52px] shrink-0 items-center justify-center rounded-[14px] bg-primary-tint">
          <CameraIcon aria-hidden="true" className="size-7 text-primary" />
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="text-lg leading-6 font-semibold">Take a photo</span>
          <span className={caption}>Of your filled-in count sheet</span>
        </span>
        <PageInput capture onFile={pick} />
      </label>

      <label className={choiceButton}>
        <span className="flex size-[52px] shrink-0 items-center justify-center rounded-[14px] bg-muted">
          <FileUpIcon aria-hidden="true" className="size-7" />
        </span>
        <span className="flex flex-col gap-0.5">
          <span className="text-lg leading-6 font-semibold">Upload a file</span>
          <span className={caption}>PDF or photo</span>
        </span>
        <PageInput onFile={pick} />
      </label>

      <section aria-label="Pages added" className={section}>
        <div className="flex items-center justify-between">
          <h2 className={overline}>Pages added</h2>
          <p className={caption}>{total === 1 ? "1 page" : `${total} pages`}</p>
        </div>
        <ul className="flex flex-wrap gap-3">
          {saved.map((url, i) => (
            <li key={url} className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                disabled={busy.has(url)}
                aria-label={
                  busy.has(url)
                    ? `Page ${i + 1}. Updating`
                    : `Page ${i + 1}. Retake or remove`
                }
                onClick={() => {
                  setSheet({ url, n: i + 1 });
                  setSheetOpen(true);
                }}
                className={cn(tileButton, busy.has(url) && "animate-pulse")}
              >
                <PageImage url={url} />
              </button>
              <span className={smallCaption}>Page {i + 1}</span>
            </li>
          ))}
          {shown.map((page, i) => (
            <li key={page.id} className="flex flex-col items-center gap-1.5">
              <span
                role="img"
                aria-label={`Page ${saved.length + i + 1}. Uploading`}
                className={cn(tile, "animate-pulse")}
              >
                <PageIcon pdf={page.pdf} />
              </span>
              <span className={smallCaption}>Page {saved.length + i + 1}</span>
            </li>
          ))}
          {failed.map((page, i) => (
            <li key={page.id} className="flex flex-col items-center gap-1.5">
              <button
                type="button"
                aria-label={`Page ${saved.length + shown.length + i + 1} didn't upload. Retry`}
                onClick={retry}
                className={tileButton}
              >
                <PageIcon pdf={page.pdf} />
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-card/80 text-[13px] font-bold text-primary-text-strong">
                  <RotateCwIcon
                    aria-hidden="true"
                    className="size-[22px] text-primary-text"
                    strokeWidth={2.4}
                  />
                  Retry
                </span>
              </button>
              <span
                className={cn(
                  smallCaption,
                  "font-semibold text-primary-text-strong",
                )}
              >
                Didn&apos;t upload
              </span>
            </li>
          ))}
          <li>
            <label className="flex h-[124px] w-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed text-[13px] font-semibold text-primary-text has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
              <PlusIcon
                aria-hidden="true"
                className="size-[22px] text-primary"
                strokeWidth={2.5}
              />
              Add page
              <PageInput capture onFile={pick} />
            </label>
          </li>
        </ul>
        <p className={cn(caption, "text-sm leading-[18px]")}>
          {failed.length > 0
            ? "No signal? Pages stay here until they upload. Tap Retry when you're back in range."
            : "Tap a page to retake or remove it."}
        </p>
        {error && (
          <p role="alert" className={errorText}>
            {error}
          </p>
        )}
      </section>

      {/* Opened from the page sheet, which clicks one during the tap, as iOS
          opens a picker only from one: the camera for a photo page, the file
          picker for a PDF page. */}
      <PageInput ref={retakePhoto} capture hidden onFile={retake} />
      <PageInput ref={replaceFile} hidden onFile={retake} />

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="gap-2.5 pt-2.5 pr-[max(1.25rem,env(safe-area-inset-right))] pb-[max(1.75rem,env(safe-area-inset-bottom))] pl-[max(1.25rem,env(safe-area-inset-left))]"
        >
          <span
            aria-hidden="true"
            className="mb-1.5 h-[5px] w-10 self-center rounded-full bg-border"
          />
          <div className="flex items-center justify-between pb-1">
            <SheetTitle className="font-heading text-2xl font-semibold">
              Page {sheet?.n}
            </SheetTitle>
            <SheetClose
              aria-label="Close"
              className={cn(
                tapTarget,
                "-my-2 -mr-2 flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted",
              )}
            >
              <XIcon className="size-5" strokeWidth={2.5} />
            </SheetClose>
          </div>
          {sheet && readPhotos.includes(sheet.url) && hasLines && (
            // changePhotos clears the lines of a count whose read page
            // changes, as its items can't be told from the other pages'.
            <SheetDescription className={cn(caption, "pb-1")}>
              Your sheet has been read. Retaking or removing this page clears
              your review, edits included, and you&apos;ll read the sheet again.
            </SheetDescription>
          )}
          <button
            type="button"
            className={sheetButton}
            onClick={() => {
              (isPdf ? replaceFile : retakePhoto).current?.click();
              setSheetOpen(false);
            }}
          >
            {isPdf ? (
              <FileUpIcon aria-hidden="true" className="size-[22px]" />
            ) : (
              <CameraIcon
                aria-hidden="true"
                className="size-[22px] text-primary"
              />
            )}
            {isPdf ? "Upload a file" : "Retake photo"}
          </button>
          <button
            type="button"
            className={cn(sheetButton, "text-primary-text")}
            onClick={() => sheet && remove(sheet.url)}
          >
            <Trash2Icon aria-hidden="true" className="size-[22px]" />
            Remove page
          </button>
        </SheetContent>
      </Sheet>

      <div className={cn(stickyFooter, "flex flex-col gap-2.5")}>
        {showRead && (
          // Off until every page is saved, as the sheet is read from the
          // pages the count holds.
          <Button
            size="cta"
            disabled={waiting || unread.length === 0}
            onClick={read}
          >
            {readPhotos.length === 0
              ? "Read my sheet"
              : newPages === 1
                ? "Read the new page"
                : `Read the ${newPages} new pages`}
          </Button>
        )}
        {/* Shown once a page is read or the count has lines, the rule
            ReviewPage's Loaded (review/page.tsx) redirects by; change them
            together. Off until every page is saved, as Read my sheet is: a
            page the count doesn't hold yet can't stop Submit. */}
        {(readPhotos.length > 0 || hasLines) &&
          (waiting ? (
            <Button
              variant={reviewVariant}
              size="cta"
              disabled
              className={cn(reviewLook)}
            >
              Review inventory
            </Button>
          ) : (
            <Link
              href="/order/count/review"
              className={cn(
                buttonVariants({ variant: reviewVariant, size: "cta" }),
                reviewLook,
              )}
            >
              Review inventory
            </Link>
          ))}
      </div>
    </div>
  );
}

// A file input inside its label, which is the control the chef taps. capture
// opens the camera on a phone; desktop browsers ignore it.
// hidden takes it out of the tab order and the accessibility tree, for an
// input opened from code rather than through a label.
function PageInput({
  ref,
  capture = false,
  hidden = false,
  onFile,
}: {
  ref?: Ref<HTMLInputElement>;
  capture?: boolean;
  hidden?: boolean;
  onFile: (file: File) => void;
}) {
  return (
    <input
      ref={ref}
      type="file"
      tabIndex={hidden ? -1 : undefined}
      aria-hidden={hidden || undefined}
      accept={capture ? "image/*" : "application/pdf,image/*"}
      capture={capture ? "environment" : undefined}
      className="sr-only"
      onChange={(event) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        // Cleared so picking the same file again still fires change.
        input.value = "";
        if (file) onFile(file);
      }}
    />
  );
}

function PageIcon({ pdf }: { pdf: boolean }) {
  if (pdf) return <PdfMark />;
  return (
    <CameraIcon aria-hidden="true" className="size-7 text-muted-foreground" />
  );
}
