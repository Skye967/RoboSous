import { drizzle } from "drizzle-orm/node-postgres";

// A direct connection shared by the Bun scripts in db/. Neon's pooled URL runs
// PgBouncer in transaction mode, which migrations should not go through; the
// unpooled URL is a direct connection. The seed would work through the
// pooler too; it shares this module so the scripts have one connection setup.
const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) {
  throw new Error(
    "DATABASE_URL_UNPOOLED is not set: run `vercel env pull .env.local` or set it in your shell.",
  );
}

// pg 8 treats sslmode=require, prefer and verify-ca as verify-full and warns
// that pg 9 will give them libpq's weaker meaning; naming verify-full keeps
// today's checks and silences the warning. Other modes, such as disable for a
// local server, pass through.
export const db = drizzle(
  url.replace(
    /([?&]sslmode=)(?:require|prefer|verify-ca)(?=&|$)/,
    "$1verify-full",
  ),
);
