import { connect } from "./connect";

// A direct connection shared by the Bun scripts in db/. Neon's pooled URL runs
// PgBouncer in transaction mode, which migrations should not go through; the
// unpooled URL is a direct connection. The seed would work through the
// pooler too; it shares this module so the scripts have one connection setup.
export const db = connect("DATABASE_URL_UNPOOLED");
