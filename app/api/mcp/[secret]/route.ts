import { timingSafeEqual } from "node:crypto";
import { handleRpc, type RpcMessage, type RpcResponse, type ToolCtx } from "@/lib/mcp";
import { bangkokDate } from "@/lib/progress";
import { loadAsEditor, rpcAsEditor } from "@/lib/serverDb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function authorized(secret: string): boolean {
  const expected = process.env.MCP_SECRET ?? "";
  if (expected.length < 24) return false;
  const a = Buffer.from(secret);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(req: Request, { params }: { params: Promise<{ secret: string }> }) {
  const { secret } = await params;
  if (!authorized(secret)) return new Response("Not found", { status: 404 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }

  const origin = new URL(req.url).origin;
  const ctx: ToolCtx = { load: loadAsEditor, rpc: rpcAsEditor, today: () => bangkokDate(), siteUrl: process.env.SITE_URL ?? origin };
  const batch = Array.isArray(body);
  const messages = (batch ? body : [body]) as RpcMessage[];
  const responses = (await Promise.all(messages.map((m) => handleRpc(m, ctx)))).filter((r): r is RpcResponse => r !== null);

  if (!responses.length) return new Response(null, { status: 202 });
  return Response.json(batch ? responses : responses[0], { headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}

export async function DELETE() {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
}
