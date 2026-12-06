import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { get } from "@vercel/blob";
import { z } from "zod";
import { PAGE_TYPES, type PageType } from "@/lib/order";
import { type Page, readFile } from "../claude";

// One page of the count sheet as the model reads it. Bounds aren't in the
// schema: the SDK checks them after the reply, so one bad row would fail the
// whole page; readPage checks the quantities itself.
const sheetPage = z.object({
  readable: z.boolean(),
  rows: z.array(
    z.object({
      section: z.string().nullable(),
      name: z.string(),
      unit: z.string().nullable(),
      quantity: z.number().nullable(),
    }),
  ),
});
const format = betaZodOutputFormat(sheetPage);

const PROMPT = `This is a restaurant's inventory count sheet, one photographed page or a PDF of one or more pages: printed rows of items, each with a unit, under headings for where they are kept (such as Walk-in or Dry storage), and a column the chef filled in by hand with how much is on hand.

Return every item row in the order it is written, page by page, top to bottom.
- section: the heading the row is under, without words such as "(continued)"; null if there is none.
- name and unit: as printed. A name written by hand on a blank line is a row too.
- quantity: the handwritten number, read as best you can even where it is hard to make out; the chef checks the list against the photo. Fractions such as ½, ¼ and ¾, and mixed numbers such as 1½, are decimals (0.5, 0.25, 0.75, 1.5). 0, a dash or an X means 0. A line left blank is null.
Skip column headings and lines with nothing printed or written on them.

Set readable to false, with no rows, only if a page is too blurry, dark or cut off to read.`;

type SheetRow = {
  section?: string;
  name: string;
  unit?: string;
  quantity: number | null;
};

// A page of the count sheet from its blob url, ready to send, or null when it
// isn't in the store. A Blob or network failure, or a type PAGE_TYPES doesn't
// list, throws.
export async function loadPage(url: string): Promise<Page | null> {
  const photo = await get(url, { access: "private" });
  if (photo?.statusCode !== 200) return null;
  const type = PAGE_TYPES[photo.blob.contentType as PageType]?.block;
  if (!type) throw new Error(`A page of type ${photo.blob.contentType}`);
  const data = Buffer.from(
    await new Response(photo.stream).arrayBuffer(),
  ).toString("base64");
  return { type, data };
}

// The rows of one page of the count sheet, or null when it can't be read:
// whenever readFile gives null, and when the model finds the page unreadable,
// so a PDF with any one page too blurry to read counts, its clear pages
// included. A page with no counted row is unreadable too, as a page with
// nothing counted on it can't be told from a photo the model missed; a blank
// page inside a PDF is fine as long as another page has counts. Any other
// failure throws.
export async function readPage(
  page: Page,
  signal: AbortSignal,
): Promise<SheetRow[] | null> {
  const read = await readFile(page, PROMPT, format, "A count page", signal);
  if (!read?.readable) return null;
  const rows = read.rows.map((row) => ({
    section: row.section ?? undefined,
    name: row.name,
    unit: row.unit ?? undefined,
    // A count is never negative, so one read that way is left out as not
    // counted (ARCHITECTURE.md), not guessed as 0.
    quantity: row.quantity !== null && row.quantity >= 0 ? row.quantity : null,
  }));
  return rows.some((row) => row.quantity !== null) ? rows : null;
}
