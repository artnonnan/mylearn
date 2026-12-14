import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { fetchData, type Data } from "./data";
import { must } from "./supabase";

let token: string | null = null;

export function makeClient(t: string | null): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Supabase env vars are missing");
  return createClient(url, key, { auth: { persistSession: false }, global: { headers: t ? { "x-edit-token": t } : {} } });
}

/** A client signed in as "claude-duet" with EDIT_PIN, used by the MCP endpoint. */
export async function editorClient(): Promise<SupabaseClient> {
  if (token) {
    const c = makeClient(token);
    const { data } = await c.rpc("check_edit_session");
    if (typeof data === "string" && data) return c;
    token = null;
  }
  const pin = process.env.EDIT_PIN;
  if (!pin) throw new Error("EDIT_PIN is not set on the server");
  const res = must(await makeClient(null).rpc("login_edit", { p_pin: pin, p_name: "claude-duet" })) as { ok: boolean; token?: string; error?: string };
  if (!res.ok || !res.token) throw new Error(res.error ?? "login failed");
  token = res.token;
  return makeClient(token);
}

export async function loadAsEditor(): Promise<Data> {
  return fetchData(await editorClient());
}

export async function rpcAsEditor(name: string, args: Record<string, unknown>): Promise<unknown> {
  const c = await editorClient();
  return must(await c.rpc(name, args));
}
