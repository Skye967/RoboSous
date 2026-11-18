import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";

// `drizzle-kit migrate` runs this same migrator but exits 1 on a failure
// without printing the error, so `bun run db:migrate` calls it directly. The
// defaults keep drizzle-kit's history table, drizzle.__drizzle_migrations.

// Neon's pooled URL runs PgBouncer in transaction mode, which migrations
// should not go through; the unpooled URL is a direct connection.
const url = process.env.DATABASE_URL_UNPOOLED;
if (!url) {
  throw new Error(
    "DATABASE_URL_UNPOOLED is not set: run `vercel env pull .env.local`.",
  );
}

// pg 8 treats sslmode=require, prefer and verify-ca as verify-full and warns
// that pg 9 will give them libpq's weaker meaning; naming verify-full keeps
// today's checks and silences the warning. Other modes, such as disable for a
// local server, pass through.
const db = drizzle(
  url.replace(
    /([?&]sslmode=)(?:require|prefer|verify-ca)(?=&|$)/,
    "$1verify-full",
  ),
);
// Must match `out` in drizzle.config.ts.
await migrate(db, { migrationsFolder: "./drizzle" });
await db.$client.end();
