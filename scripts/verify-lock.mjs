// Run by CI after migrations: confirms strangers get nothing from production.
// Uses DATABASE_URL only. Read-only (anon checks are rolled back).
import pg from "pg";
import { lockChecks, PERSONAL_TABLES } from "./lock-checks.mjs";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is missing");
  process.exit(1);
}
const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: false } });
await client.connect();
const { results, kept } = await lockChecks((sql) => client.query(sql));
await client.end();

console.log("rows kept:", PERSONAL_TABLES.map((t) => `${t}=${kept[t]}`).join(" "));
for (const r of results) console.log(`${r.ok ? "ok  " : "FAIL"} ${r.label}`);
const failed = results.filter((r) => !r.ok).length;
if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
console.log("database lock verified");
