import { describe, expect, it } from "vitest";
// @ts-expect-error plain JS module shared with the production check
import { lockChecks } from "../scripts/lock-checks.mjs";
import { migrate, supabaseLikeDb } from "./pg";

describe("production lock checks", () => {
  it("pass on a freshly migrated database", async () => {
    const db = await supabaseLikeDb();
    await migrate(db);
    const { results, kept } = await lockChecks((sql: string) => db.query(sql));
    expect(results.filter((r: { ok: boolean }) => !r.ok)).toEqual([]);
    expect(kept.lessons).toBe(8);
  });
});
