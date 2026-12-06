import { MAX_PAGE_BYTES, MAX_PAGE_MB } from "@/lib/order";

// A photo or PDF picked on the phone, made ready to send to a Server Action
// that reads it: a count sheet's page (count/take-inventory.tsx) or an order
// guide (guide/import/import-flow.tsx). Runs in the browser.

// A photo is redrawn with its long side at most this many pixels, as a JPEG,
// so it uploads in well under MAX_PAGE_BYTES on a weak signal and stays sharp
// enough to read handwriting or small print.
const LONG_SIDE = 2400;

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
export function isPdfFile(file: File) {
  return (
    file.type === "application/pdf" ||
    (!file.type.startsWith("image/") && /\.pdf$/i.test(file.name))
  );
}

// The file as it is sent, or why it can't be: notPage when it is neither a
// photo nor a PDF. Anything that isn't a PDF is tried as a photo, as some
// pickers give a photo no type.
export async function prepare(
  file: File,
  notPage: string,
): Promise<File | string> {
  let page: File;
  if (isPdfFile(file)) {
    // Typed, as the Server Actions check the type.
    page = new File([file], file.name, { type: "application/pdf" });
  } else {
    try {
      page = await shrink(file);
    } catch {
      return file.type.startsWith("image/")
        ? "That photo couldn't be opened. Try another."
        : notPage;
    }
  }
  return page.size > MAX_PAGE_BYTES
    ? `That file is over ${MAX_PAGE_MB} MB.`
    : page;
}
