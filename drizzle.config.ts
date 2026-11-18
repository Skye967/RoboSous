import { defineConfig } from "drizzle-kit";

// drizzle-kit is used to generate migrations; db/migrate.ts applies them, so
// this config has no dbCredentials.
export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema.ts",
  out: "./drizzle", // Also `migrationsFolder` in db/migrate.ts.
});
