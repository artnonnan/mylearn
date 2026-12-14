import { syncToMyLevel, type SyncRow } from "@/lib/mylevel";
import { makeClient } from "@/lib/serverDb";
import { must } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Called by the site after a first pass, with the owner's own session token.
// The token is checked by the database; nothing here works without a signed-in owner.
export async function POST(req: Request) {
  const token = req.headers.get("x-edit-token");
  if (!token) return Response.json({ error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });

  const url = process.env.MYLEVEL_MCP_URL;
  if (!url) return Response.json({ skipped: "ยังไม่ได้ตั้ง MYLEVEL_MCP_URL" }, { headers: { "Cache-Control": "no-store" } });

  const client = makeClient(token);
  const { data: name } = await client.rpc("check_edit_session");
  if (typeof name !== "string" || !name) return Response.json({ error: "ต้องเข้าสู่ระบบก่อน" }, { status: 401 });

  try {
    const summary = await syncToMyLevel({
      claim: async (limit) => must(await client.rpc("claim_mylevel_sync", { p_limit: limit })) as SyncRow[],
      finish: async (id, ok, result) => {
        must(await client.rpc("finish_mylevel_sync", { p_id: id, p_ok: ok, p_result: result }));
      },
      fetch,
      url,
      type: process.env.MYLEVEL_ACTIVITY_TYPE || "mylearn",
    });
    return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
