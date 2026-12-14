// Logs first passes into My Level through its MCP endpoint (log_activity).
// The attempts table is the outbox: claim_mylevel_sync hands out rows that were not sent yet,
// finish_mylevel_sync marks them sent, or puts them back in the queue when the call failed.

export type SyncRow = {
  id: string;
  kind: "lesson" | "exam" | "review";
  created_at: string;
  score: number;
  total: number;
  xp: number;
  minutes: number;
  title: string;
  stage_title: string;
  category_name: string;
};

export type SyncDeps = {
  claim: (limit: number) => Promise<SyncRow[]>;
  finish: (id: string, ok: boolean, result: string) => Promise<void>;
  fetch: typeof fetch;
  url: string;
  type: string;
};

export type SyncSummary = { sent: number; failed: number; errors: string[] };

function bangkokDate(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
}

export function activityFor(row: SyncRow, type: string) {
  const what = row.kind === "exam" ? "สอบผ่าน" : "เรียนจบ";
  return {
    type,
    title: row.title,
    date: bangkokDate(row.created_at),
    amount: row.minutes,
    note: `MyLearn · ${row.category_name} · ${row.stage_title} · ${what} ${row.score}/${row.total} · +${row.xp} XP (mylearn:${row.id})`,
  };
}

let nextId = 1;

/** Calls one MCP tool over JSON-RPC and returns its text, or throws with the server's message. */
export async function callTool(f: typeof fetch, url: string, name: string, args: Record<string, unknown>): Promise<string> {
  const res = await f(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method: "tools/call", params: { name, arguments: args } }),
  });
  if (!res.ok) throw new Error(`My Level ตอบกลับ HTTP ${res.status}`);
  const body = (await res.json()) as {
    result?: { content?: { type: string; text?: string }[]; isError?: boolean };
    error?: { message: string };
  };
  if (body.error) throw new Error(body.error.message);
  const text = (body.result?.content ?? []).map((c) => c.text ?? "").join("\n");
  if (body.result?.isError) throw new Error(text || "My Level บันทึกไม่สำเร็จ");
  return text;
}

export async function syncToMyLevel(deps: SyncDeps, limit = 20): Promise<SyncSummary> {
  const rows = await deps.claim(limit);
  const out: SyncSummary = { sent: 0, failed: 0, errors: [] };
  for (const row of rows) {
    try {
      await callTool(deps.fetch, deps.url, "log_activity", activityFor(row, deps.type));
      await deps.finish(row.id, true, "ok");
      out.sent++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      out.failed++;
      out.errors.push(msg);
      await deps.finish(row.id, false, msg).catch(() => {});
    }
  }
  return out;
}
