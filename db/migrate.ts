import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db } from "./direct";

// `drizzle-kit migrate` runs this same migrator but exits 1 on a failure
// without printing the error, so `bun run db:migrate` calls it directly. The
// defaults keep drizzle-kit's history table, drizzle.__drizzle_migrations.

// Must match `out` in drizzle.config.ts.
await migrate(db, { migrationsFolder: "./drizzle" });
await db.$client.end();
