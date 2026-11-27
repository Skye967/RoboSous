import "server-only";
import { connect } from "./connect";

export type { Transaction } from "./connect";

// The app's connection, through Neon's pooled URL; the scripts in db/ use the
// direct one in db/direct.ts. pg opens connections on the first query, not
// here, so a build that only imports this module needs the variable set but
// never connects.
export const db = connect("DATABASE_URL");
