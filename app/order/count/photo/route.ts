import type { NextRequest } from "next/server";
import { get } from "@vercel/blob";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { inventoryCount } from "@/db/schema";
import { demoRestaurant } from "@/lib/tonight";

const notFound = () => new Response(null, { status: 404 });

// A count sheet's page from the private Blob store, by its blob url
// (?url=…). Only a url one of the restaurant's counts holds is served, so the
// route can't read anything else in the store. A page's url names its bytes
// for good, as store() in actions.ts never writes a url a count holds and a
// retake saves a new blob, so the browser keeps it.
export async function GET(request: NextRequest) {
  const url = z.url().safeParse(request.nextUrl.searchParams.get("url"));
  if (!url.success) return notFound();

  const place = await demoRestaurant();
  if (!place) return notFound();
  const [held] = await db
    .select({ id: inventoryCount.id })
    .from(inventoryCount)
    .where(
      and(
        eq(inventoryCount.restaurantId, place.id),
        sql`${inventoryCount.photos} @> ${JSON.stringify([url.data])}::jsonb`,
      ),
    )
    .limit(1);
  if (!held) return notFound();

  let photo;
  try {
    photo = await get(url.data, { access: "private" });
  } catch (error) {
    // Blob itself failed, or its sign-in did, such as an expired token.
    console.error("Reading a count photo failed:", error);
    return new Response(null, { status: 502 });
  }
  if (photo?.statusCode !== 200) return notFound();
  return new Response(photo.stream, {
    headers: {
      "Content-Type": photo.blob.contentType,
      "Content-Length": String(photo.blob.size),
      "Cache-Control": "private, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
      // A stored file's type is the one the phone sent, so a page opened on
      // its own, a PDF most of all, can't run as the app.
      "Content-Security-Policy": "sandbox",
    },
  });
}
