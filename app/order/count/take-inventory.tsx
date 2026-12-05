"use client";

import {
  type Ref,
  useLayoutEffect,
  useOptimistic,
  useRef,
  useState,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import {
  CameraIcon,
  FileTextIcon,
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
} from "@/app/(tabs)/shared";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
} from "@/components/ui/sheet";
import { MAX_PAGE_BYTES, MAX_PAGE_MB } from "@/lib/order";
import { addPage, readSheet, removePage, retakePage } from "./actions";
import { CouldntRead, Reading } from "./read-sheet";

type Result = Awaited<ReturnType<typeof removePage>>;

// A photo is redrawn with its long side at most this many pixels, as a JPEG,
// so it uploads in well under MAX_PAGE_BYTES on a weak signal and stays sharp
// enough to read handwriting.
const LONG_SIDE = 2400;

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

// The phone's own browser rotates a photo by its EXIF tag as it decodes it,
// and the redraw leaves the tag (and any location) behind.
async function shrink(file: File): Promise<File> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LONG_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", 0.85),
  );
  // Freed now rather than when collected, as iOS limits the canvas memory a
  // page holds at once.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error("The photo couldn't be redrawn.");
  return new File([blob], "page.jpg", { type: "image/jpeg" });
}

// Some pickers give a PDF no type, or another name for it, so its name
// counts too.
function isPdfFile(file: File) {
  return (
    file.type === "application/pdf" ||
    (!file.type.startsWith("image/") && /\.pdf$/i.test(file.name))
  );
}

// The page as it is sent, or why it can't be. Anything that isn't a PDF is
// tried as a photo, as some pickers give a photo no type.
async function prepare(file: File): Promise<File | string> {
  let page: File;
  if (isPdfFile(file)) {
    // Typed, as addPage checks the type.
    page = new File([file], file.name, { type: "application/pdf" });
  } else {
    try {
      page = await shrink(file);
    } catch {
      return file.type.startsWith("image/")
        ? "That photo couldn't be opened. Try another."
        : "Only a photo or a PDF can be added.";
    }
  }
  return page.size > MAX_PAGE_BYTES
    ? `That file is over ${MAX_PAGE_MB} MB.`
    : page;
}

function pageForm(date: string, id: string, file: File, old?: string) {
  const form = new FormData();
  form.set("date", date);
  form.set("id", id);
  form.set("file", file);
  if (old) form.set("old", old);
  return form;
}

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
// saves it.
export function TakeInventory({
  date,
  photos,
}: {
  date: string;
  photos: string[];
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
  // While the sheet is read, and after, the pages that couldn't be read.
  const [step, setStep] = useState<
    null | "reading" | { unreadable: number[]; lines: number }
  >(null);

  // With cacheComponents, this screen stays mounted but hidden after the chef
  // leaves it, keeping its state. The cleanup runs as it hides, so coming
  // back never finds the page sheet open. Failed pages are kept on purpose:
  // the tip says they stay until they upload. They are lost on a reload.
  // A finished read's screen is left behind too, so coming back shows the
  // pages; a read still running keeps Reading, so it can't be started twice,
  // and if it finishes while the chef is away, its result is there on return.
  useLayoutEffect(() => {
    visible.current = true;
    return () => {
      visible.current = false;
      setSheetOpen(false);
      setStep((step) => (step === "reading" ? step : null));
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
      file: prepare(file),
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
      const page = await prepare(file);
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

  // Reads the saved pages into the count's lines, then opens the review, or
  // shows the pages that couldn't be read. Not held to REPLY_MS: reading takes
  // as long as the model does. Not awaited inside a transition either: a tab
  // tapped while an async transition is pending joins it and waits, so the
  // chef couldn't leave until the read was done.
  async function read() {
    setError(null);
    setStep("reading");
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
      // The chef left while it read: the lines are saved, and the pages
      // show on return rather than the review opening over another tab,
      // with no sign of the read; reading again replaces the lines.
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

  if (step === "reading") {
    return (
      <Reading pages={saved.length}>
        <PageImage url={saved[0]} />
      </Reading>
    );
  }
  if (step) {
    const first = saved[step.unreadable[0] - 1];
    return (
      <div className="flex flex-1 flex-col">
        <CouldntRead
          unreadable={step.unreadable}
          pages={saved.length}
          lines={step.lines}
          pdf={isPdfPage(first)}
          onRetake={() => setStep(null)}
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
              className="-my-2 -mr-2 flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <XIcon className="size-5" strokeWidth={2.5} />
            </SheetClose>
          </div>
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

      <div className={stickyFooter}>
        {/* Off until every page is saved, as the sheet is read from the
            pages the count holds. */}
        <Button
          size="cta"
          disabled={
            saved.length === 0 ||
            shown.length > 0 ||
            failed.length > 0 ||
            busy.size > 0
          }
          onClick={read}
        >
          Read my sheet
        </Button>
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

// pathOf in actions.ts names a PDF page .pdf.
function isPdfPage(url: string) {
  return url.endsWith(".pdf");
}

// A saved page: its photo, or a PDF's mark, since the browser can't draw a
// PDF as an image.
function PageImage({ url }: { url: string }) {
  if (isPdfPage(url)) return <PdfMark />;
  return (
    // Not next/image: its optimizer keeps its own copy of each photo, and
    // the route would have to be allowed in next.config.ts.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={`/order/count/photo?url=${encodeURIComponent(url)}`}
      alt=""
      className="size-full object-cover"
    />
  );
}

function PageIcon({ pdf }: { pdf: boolean }) {
  if (pdf) return <PdfMark />;
  return (
    <CameraIcon aria-hidden="true" className="size-7 text-muted-foreground" />
  );
}

function PdfMark() {
  return (
    <span className="flex flex-col items-center gap-1 text-[13px] font-bold text-muted-foreground">
      <FileTextIcon aria-hidden="true" className="size-7" />
      PDF
    </span>
  );
}
