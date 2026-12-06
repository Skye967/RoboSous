import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { AutoParseableBetaOutputFormat } from "@anthropic-ai/sdk/lib/beta-parser";
import type { PAGE_TYPES, PageType } from "@/lib/order";

// The Claude API call that reads a page: a count sheet (count/read.ts) or an
// imported order guide (guide/read.ts).

// The timeout bounds the wait for a reply to start. A request that can't
// connect, times out, or is answered 408, 409, 429 or 5xx is retried once,
// unless the API's x-should-retry header says not, before its reply starts;
// a failure mid-reply isn't. The maxDuration of app/order/layout.tsx bounds
// the whole read, and GUIDE_TIME in app/order/guide/actions.ts a guide's;
// change them together.
const client = new Anthropic({ timeout: 120_000, maxRetries: 1 });

// A photo or PDF as the API is sent it, base64.
export type Page = {
  type: (typeof PAGE_TYPES)[PageType]["block"];
  data: string;
};

// The page read into format, or null when there's no finished answer to
// parse, or when it can't be parsed. Any reply but a finished one counts, so a reply cut off at
// max_tokens, or declined by every model, comes back null; so does a PDF the
// API won't take, such as a corrupt or locked file. A photo the API refuses
// throws instead, as the phone redraws every photo, so the request is the
// likelier fault. Any other failure throws. what names the page in the log,
// such as "A count page".
export async function readFile<T>(
  { type, data }: Page,
  prompt: string,
  format: AutoParseableBetaOutputFormat<T>,
  what: string,
  signal: AbortSignal,
): Promise<T | null> {
  // Streamed, so a long reply isn't cut off by the request timeout. The
  // schema goes as plain JSON rather than format: given format, the stream
  // parses every text block, and after a fallback the declining model's
  // unfinished text comes first and fails it.
  let message;
  try {
    message = await client.beta.messages
      .stream(
        {
          model: "claude-opus-5-5",
          max_tokens: 64000,
          // A request the model declines is run again on its fallback model.
          betas: ["server-side-fallback-2026-07-01"],
          fallbacks: "default",
          output_config: {
            format: { type: "json_schema", schema: format.schema },
            effort: "medium",
          },
          messages: [
            {
              role: "user",
              content: [
                type === "image"
                  ? {
                      type: "image",
                      source: {
                        type: "base64",
                        media_type: "image/jpeg",
                        data,
                      },
                    }
                  : {
                      type: "document",
                      source: {
                        type: "base64",
                        media_type: "application/pdf",
                        data,
                      },
                    },
                { type: "text", text: prompt },
              ],
            },
          ],
        },
        { signal },
      )
      .finalMessage();
  } catch (error) {
    if (type === "document" && error instanceof Anthropic.BadRequestError) {
      console.error(`${what}'s PDF was refused:`, error);
      return null;
    }
    throw error;
  }

  if (message.stop_reason !== "end_turn") {
    console.error(
      `Reading ${what.toLowerCase()} stopped (${message.stop_reason}).`,
      message.stop_details ?? "",
    );
    return null;
  }
  // The last text block is the answering model's.
  const block = message.content.findLast((b) => b.type === "text");
  if (!block) {
    console.error(`${what}'s reply had no text.`);
    return null;
  }
  try {
    return format.parse(block.text);
  } catch (error) {
    console.error(`${what}'s reply couldn't be parsed:`, error);
    return null;
  }
}
