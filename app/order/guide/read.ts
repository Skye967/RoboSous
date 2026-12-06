import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { GuidePageRow } from "@/lib/guide-import";
import { type Page, readFile } from "../claude";

// An order guide as the model reads it. Bounds aren't in the schema: the SDK
// checks them after the reply, so one bad row would fail the whole read;
// guidePageItems, on the phone, checks the rows itself.
const guidePage = z.object({
  rows: z.array(
    z.object({
      name: z.string(),
      vendor: z.string().nullable(),
      unit: z.string().nullable(),
      par: z.number().nullable(),
    }),
  ),
});
const format = betaZodOutputFormat(guidePage);

const PROMPT = `This is a restaurant's order guide, one photographed page or a PDF of one or more pages: a printed list of the items the restaurant orders, each with its vendor (supplier), its unit and maybe a par level.

Return every item row in the order it is printed, page by page, top to bottom.
- name: the item's name or description as printed, not its item number or code.
- vendor: the supplier selling the item, never the restaurant ordering it. Take it from the row's vendor or supplier column if there is one; otherwise from the vendor heading the row is under, which carries on to the next page until another one starts. If there is neither, but the title or letterhead names the one supplier the whole guide is from, use that name for every row. null if no vendor is given for the row on what you can see, such as rows at the top of a photographed page before its first heading.
- unit: the unit of measure (such as case, lb or each) as printed; null if there is none.
- par: the par level as a number; null if there is no par column or the cell is blank, a dash or an X.
Skip titles, column headings, vendor headings themselves, totals and blank lines.

Return no rows if the page is too blurry, dark or cut off to read.`;

// The rows of an order guide, or null when it can't be read: whenever
// readFile gives null, and when no row is read, as a guide with no items
// can't be told from a page the model couldn't make out. Any other failure
// throws.
export async function readGuidePage(
  page: Page,
  signal: AbortSignal,
): Promise<GuidePageRow[] | null> {
  const read = await readFile(page, PROMPT, format, "An order guide", signal);
  return read && read.rows.length > 0 ? read.rows : null;
}
