import { describe, expect, it } from "vitest";
import { activityFor, callTool, syncToMyLevel, type SyncRow } from "@/lib/mylevel";

const row = (over: Partial<SyncRow> = {}): SyncRow => ({
  id: "a1",
  kind: "lesson",
  created_at: "2026-12-14T18:30:00Z", // 01:30 on the 15th in Bangkok
  score: 4,
  total: 5,
  xp: 40,
  minutes: 5,
  title: "ระบบคิดเร็ว ระบบคิดช้า",
  stage_title: "การคิดและอคติ",
  category_name: "จิตวิทยา",
  ...over,
});

function fakeFetch(reply: (body: { params: { name: string; arguments: Record<string, unknown> } }) => unknown, status = 200) {
  const calls: { url: string; body: { params: { name: string; arguments: Record<string, unknown> } } }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    calls.push({ url, body });
    return new Response(JSON.stringify(reply(body)), { status });
  }) as unknown as typeof fetch;
  return { f, calls };
}

describe("My Level sync", () => {
  it("turns a first pass into a log_activity call on the Bangkok date", () => {
    const a = activityFor(row(), "mylearn");
    expect(a).toMatchObject({ type: "mylearn", title: "ระบบคิดเร็ว ระบบคิดช้า", date: "2026-12-15", amount: 5 });
    expect(a.note).toContain("mylearn:a1");
    expect(activityFor(row({ kind: "exam" }), "mylearn").note).toContain("สอบผ่าน");
  });

  it("marks rows sent, and puts failed ones back in the queue", async () => {
    const finished: [string, boolean, string][] = [];
    const { f, calls } = fakeFetch((b) =>
      b.params.arguments.title === "bad"
        ? { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "ไม่พบประเภท" }], isError: true } }
        : { jsonrpc: "2.0", id: 1, result: { content: [{ type: "text", text: "{}" }] } },
    );
    const out = await syncToMyLevel({
      claim: async () => [row(), row({ id: "a2", title: "bad" })],
      finish: async (id, ok, result) => void finished.push([id, ok, result]),
      fetch: f,
      url: "https://example.test/api/mcp/x",
      type: "mylearn",
    });
    expect(out).toEqual({ sent: 1, failed: 1, errors: ["ไม่พบประเภท"] });
    expect(finished).toEqual([
      ["a1", true, "ok"],
      ["a2", false, "ไม่พบประเภท"],
    ]);
    expect(calls[0].body.params.name).toBe("log_activity");
  });

  it("reports HTTP and protocol errors", async () => {
    await expect(callTool(fakeFetch(() => ({}), 404).f, "u", "log_activity", {})).rejects.toThrow("HTTP 404");
    await expect(callTool(fakeFetch(() => ({ error: { message: "Unknown tool" } })).f, "u", "x", {})).rejects.toThrow("Unknown tool");
  });
});
