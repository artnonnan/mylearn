"use client";

import { useCallback, useEffect, useState } from "react";
import { useStore } from "@/lib/store";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "clear", "0", "back"] as const;
const MAX = 12;

export function LoginScreen() {
  const s = useStore();
  const [pin, setPin] = useState("");
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(s.error);
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(false);

  const submit = useCallback(async () => {
    if (busy || pin.length < 4) return;
    setBusy(true);
    setError(null);
    const err = await s.login(pin, remember);
    setBusy(false);
    if (err) {
      setError(err);
      setPin("");
      setShake(true);
      setTimeout(() => setShake(false), 400);
    }
  }, [busy, pin, remember, s]);

  const press = useCallback(
    (k: (typeof KEYS)[number]) => {
      if (busy) return;
      setError(null);
      if (k === "clear") setPin("");
      else if (k === "back") setPin((p) => p.slice(0, -1));
      else setPin((p) => (p.length < MAX ? p + k : p));
    },
    [busy],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target instanceof HTMLInputElement) {
        if (e.key === "Enter") void submit();
        return;
      }
      if (/^\d$/.test(e.key)) press(e.key as (typeof KEYS)[number]);
      else if (e.key === "Backspace") press("back");
      else if (e.key === "Escape") press("clear");
      else if (e.key === "Enter") void submit();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [press, submit]);

  return (
    <div className="flex min-h-[100dvh] flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-xs">
        <div className="mb-8 text-center">
          <div className="text-2xl font-bold tracking-tight text-gold glow-gold">
            My<span className="text-ink">Learn</span>
          </div>
          <p className="mt-3 text-sm text-muted">ใส่ PIN เพื่อเข้าสู่ระบบ</p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {/* Hidden field so password managers can offer to save the PIN for this site. */}
          <input type="text" name="username" autoComplete="username" value="mylearn" readOnly hidden />
          <label className="sr-only" htmlFor="pin">
            PIN
          </label>
          <input
            id="pin"
            name="pin"
            className="sr-only"
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="current-password"
            maxLength={MAX}
            value={pin}
            onChange={(e) => {
              setError(null);
              setPin(e.target.value.replace(/\D/g, "").slice(0, MAX));
            }}
          />

          <div className={`mb-2 flex h-8 items-center justify-center gap-2.5 ${shake ? "shake" : ""}`} aria-hidden>
            {pin.length === 0 ? (
              <span className="text-xs text-muted/60">กดตัวเลขด้านล่าง หรือพิมพ์บนแป้นพิมพ์</span>
            ) : (
              Array.from({ length: pin.length }, (_, i) => <span key={i} className="size-3 rounded-full bg-gold shadow-[0_0_8px_rgb(251_191_36/0.6)]" />)
            )}
          </div>

          <p role="alert" className={`mb-4 min-h-5 text-center text-sm text-danger ${error ? "" : "invisible"}`}>
            {error ?? "-"}
          </p>

          <div className="grid grid-cols-3 gap-3">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                disabled={busy}
                aria-label={k === "back" ? "ลบตัวสุดท้าย" : k === "clear" ? "ล้าง" : k}
                className={`flex h-16 items-center justify-center rounded-2xl text-2xl transition active:scale-95 disabled:opacity-40 ${
                  k === "back" || k === "clear" ? "text-base text-muted hover:text-ink" : "border border-line bg-card font-semibold hover:border-accent/60"
                }`}
              >
                {k === "back" ? "⌫" : k === "clear" ? "ล้าง" : k}
              </button>
            ))}
          </div>

          <label className="mt-6 flex cursor-pointer items-center justify-center gap-2 text-sm text-muted select-none">
            <input type="checkbox" className="size-4 accent-[var(--color-gold)]" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
            จำการเข้าสู่ระบบในเครื่องนี้
          </label>

          <button
            type="submit"
            disabled={busy || pin.length < 4}
            className="mt-5 flex h-12 w-full items-center justify-center rounded-2xl bg-gold font-semibold text-bg transition hover:brightness-110 active:scale-[0.98] disabled:opacity-40"
          >
            {busy ? "กำลังตรวจ…" : "เข้าสู่ระบบ"}
          </button>
          <p className="mt-3 text-center text-[11px] text-muted/70">
            {remember ? "เครื่องนี้จะจำไว้ 180 วันนับจากครั้งล่าสุดที่เปิด" : "จะออกจากระบบเมื่อปิดเบราว์เซอร์ หรือครบ 12 ชั่วโมง"}
          </p>
        </form>
      </div>
    </div>
  );
}
