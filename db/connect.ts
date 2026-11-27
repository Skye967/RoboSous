import { drizzle } from "drizzle-orm/node-postgres";

// pg 8 treats sslmode=require, prefer and verify-ca as verify-full and warns
// that pg 9 will give them libpq's weaker meaning; naming verify-full keeps
// today's checks and silences the warning. Other modes, such as disable for a
// local server, pass through.
function verifyFull(url: string): string {
  return url.replace(
    /([?&]sslmode=)(?:require|prefer|verify-ca)(?=&|$)/,
    "$1verify-full",
  );
}

// A transaction's handle, as both connections give it to db.transaction's
// callback.
export type Transaction = Parameters<
  Parameters<ReturnType<typeof connect>["transaction"]>[0]
>[0];

export function connect(name: "DATABASE_URL" | "DATABASE_URL_UNPOOLED") {
  const url = process.env[name];
  if (!url) {
    throw new Error(
      `${name} is not set: run \`vercel env pull .env.local\` or set it in your shell.`,
    );
  }
  // pg waits forever for a connection by default; this makes an unreachable
  // database fail the request or script instead of hanging, with room for
  // Neon to wake a suspended compute.
  return drizzle({
    connection: {
      connectionString: verifyFull(url),
      connectionTimeoutMillis: 10_000,
    },
  });
}
