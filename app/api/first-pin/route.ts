import { matchesEditPin } from "@/lib/firstPin";
import { makeClient } from "@/lib/serverDb";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const noStore = { "Cache-Control": "no-store" };

// First sign-in only: when the database has no PIN yet, the PIN typed on the login page is
// stored if it equals EDIT_PIN (set in Vercel). After that this route does nothing.
export async function POST(req: Request) {
  let pin = "";
  try {
    const body = (await req.json()) as { pin?: unknown };
    pin = typeof body.pin === "string" ? body.pin : "";
  } catch {
    return Response.json({ ok: false, error: "คำขอไม่ถูกต้อง" }, { status: 400, headers: noStore });
  }

  const db = makeClient(null);
  const { data: isSet, error } = await db.rpc("pin_is_set");
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500, headers: noStore });
  if (isSet) return Response.json({ ok: false, error: "ตั้ง PIN ไว้แล้ว" }, { status: 409, headers: noStore });

  if (!process.env.EDIT_PIN) return Response.json({ ok: false, error: "ยังไม่ได้ตั้ง EDIT_PIN ใน Vercel" }, { status: 503, headers: noStore });
  if (!matchesEditPin(pin, process.env.EDIT_PIN)) {
    return Response.json({ ok: false, error: "PIN ไม่ตรงกับ EDIT_PIN ที่ตั้งไว้" }, { status: 401, headers: noStore });
  }

  const { data, error: claimError } = await db.rpc("claim_first_pin", { p_pin: pin.trim() });
  if (claimError) return Response.json({ ok: false, error: claimError.message }, { status: 500, headers: noStore });
  const r = data as { ok: boolean; error?: string };
  return Response.json(r, { status: r.ok ? 200 : 409, headers: noStore });
}
