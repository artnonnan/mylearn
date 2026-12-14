"use client";

import { useState } from "react";
import { Card } from "@/components/ui";
import { useLoaded } from "@/lib/store";

export default function RequestsPage() {
  const s = useLoaded();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const open = s.data.requests.filter((r) => r.status === "open").reverse();
  const done = s.data.requests.filter((r) => r.status === "done").reverse();

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold">ขอหัวข้อใหม่</h1>
        <p className="text-sm text-muted">
          เขียนเรื่องที่อยากเรียนไว้ที่นี่ แล้วบอก Claude ว่า &ldquo;เขียนบทเรียน MyLearn ตามหัวข้อที่ขอไว้&rdquo; Claude จะเขียนบทเรียนและข้อสอบเพิ่มเข้าเส้นทางให้
        </p>
      </header>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!text.trim()) return;
          setBusy(true);
          if (await s.requestTopic(text.trim())) setText("");
          setBusy(false);
        }}
        className="flex flex-col gap-2"
      >
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          maxLength={500}
          placeholder="เช่น อยากเข้าใจเรื่องดอกเบี้ยทบต้น หรือ วิธีพูดต่อหน้าคนเยอะ ๆ"
          className="rounded-xl border border-line bg-card p-3 text-sm outline-none focus:border-accent"
        />
        <button disabled={busy || !text.trim()} className="h-11 rounded-xl bg-gold font-semibold text-bg disabled:opacity-40">
          {busy ? "กำลังบันทึก…" : "บันทึกหัวข้อ"}
        </button>
      </form>

      {open.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-muted">รอเขียน ({open.length})</h2>
          {open.map((r) => (
            <Card key={r.id} className="text-sm">
              💡 {r.text}
            </Card>
          ))}
        </section>
      )}

      {done.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-muted">เขียนแล้ว</h2>
          {done.map((r) => (
            <Card key={r.id} className="text-sm text-muted">
              ✅ {r.text}
              {r.note && <div className="mt-1 text-xs">{r.note}</div>}
            </Card>
          ))}
        </section>
      )}
    </div>
  );
}
