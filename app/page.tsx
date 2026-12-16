"use client";

import Link from "next/link";
import { Card, XpBar } from "@/components/ui";
import { titleFor } from "@/lib/levels";
import { useLoaded } from "@/lib/store";

export default function Home() {
  const { progress: p } = useLoaded();
  const continues = p.categories.filter((c) => c.next);

  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-col gap-3">
        <div className="flex items-end justify-between gap-3">
          <div>
            <div className="text-xs text-muted">Level รวม</div>
            <div className="text-3xl font-bold text-gold glow-gold">Level {p.overall.level}</div>
            <div className="text-sm text-muted">{titleFor(p.overall.level)}</div>
          </div>
          <div className="text-right text-sm">
            <div className={p.studiedToday ? "text-ok" : "text-muted"}>🔥 เรียนต่อเนื่อง {p.streak} วัน</div>
            <div className="text-xs text-muted">{p.studiedToday ? "วันนี้เรียนแล้ว" : "วันนี้ยังไม่ได้เรียน"}</div>
          </div>
        </div>
        <XpBar info={p.overall} />
        <div className="text-xs text-muted">
          {p.totalXp} XP · อีก {p.overall.next - p.totalXp} XP ถึง Level {p.overall.level + 1}
        </div>
      </Card>

      {p.dueReviews > 0 && (
        <Link href="/review" className="flex items-center gap-3 rounded-2xl border border-danger/40 bg-danger/10 p-4 transition hover:border-danger">
          <span className="text-3xl">🔁</span>
          <div className="flex-1">
            <div className="font-semibold">ถึงเวลาทบทวน {p.dueReviews} ข้อ</div>
            <div className="text-xs text-muted">ข้อที่เคยตอบผิด ทบทวนแล้วจะค่อย ๆ เว้นระยะห่างขึ้นจนจำได้</div>
          </div>
          <span className="text-muted">›</span>
        </Link>
      )}

      {continues.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-sm font-semibold text-muted">เรียนต่อ</h2>
          {continues.map((c) => {
            const n = c.next!;
            const href = n.kind === "lesson" ? `/lesson/${n.lesson.id}` : `/exam/${n.stage.id}`;
            return (
              <Link key={c.category.id} href={href} className="flex items-center gap-3 rounded-2xl border border-line bg-card p-3 transition hover:border-accent/60">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl text-xl" style={{ backgroundColor: `${c.category.color}22` }}>
                  {c.category.icon}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs" style={{ color: c.category.color }}>
                    {c.category.name}
                  </div>
                  <div className="truncate font-medium">{n.kind === "lesson" ? n.lesson.title : `สอบท้ายขั้น: ${n.stage.title}`}</div>
                  <div className="text-xs text-muted">{n.kind === "lesson" ? `${n.lesson.minutes} นาที · +${n.lesson.xp} XP ขึ้นไป` : "เรียนครบทุกบทในขั้นนี้แล้ว"}</div>
                </div>
                <span className="text-muted">›</span>
              </Link>
            );
          })}
        </section>
      )}

      <section className="flex flex-col gap-2">
        <h2 className="text-sm font-semibold text-muted">หมวดทั้งหมด</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {p.categories.map((c) => {
            const passed = c.stages.filter((s) => s.status === "passed").length;
            return (
              <Link key={c.category.id} href={`/c/${c.category.slug}`} className="flex flex-col gap-2 rounded-2xl border border-line bg-card p-4 transition hover:border-accent/60">
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{c.category.icon}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold">{c.category.name}</div>
                    <div className="text-xs text-muted">
                      Level {c.level.level} · {titleFor(c.level.level)}
                    </div>
                  </div>
                </div>
                <XpBar info={c.level} color={c.category.color} thin />
                <div className="text-xs text-muted">
                  เรียนแล้ว {c.doneCount}/{c.lessonCount} บท · ผ่าน {passed}/{c.stages.length} ขั้น
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <Link href="/requests" className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-muted transition hover:text-ink">
        💡 อยากเรียนเรื่องอื่น? ขอหัวข้อใหม่ได้ที่นี่
      </Link>
    </div>
  );
}
