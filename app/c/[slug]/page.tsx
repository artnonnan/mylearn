"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Card, Empty, XpBar } from "@/components/ui";
import { titleFor } from "@/lib/levels";
import { useLoaded } from "@/lib/store";

const LESSON_ICON = { done: "✅", open: "📖", locked: "🔒" } as const;

export default function CategoryPage() {
  const { slug } = useParams<{ slug: string }>();
  const { progress: p } = useLoaded();
  const c = p.categories.find((x) => x.category.slug === decodeURIComponent(slug));
  if (!c) return <Empty icon="🤔" title="ไม่พบหมวดนี้" />;

  return (
    <div className="flex flex-col gap-4">
      <Link href="/" className="text-sm text-muted hover:text-ink">
        ‹ หน้าหลัก
      </Link>
      <Card className="flex flex-col gap-2">
        <div className="flex items-center gap-3">
          <span className="text-4xl">{c.category.icon}</span>
          <div>
            <h1 className="text-xl font-bold">{c.category.name}</h1>
            <div className="text-sm" style={{ color: c.category.color }}>
              Level {c.level.level} · {titleFor(c.level.level)}
            </div>
          </div>
        </div>
        {c.category.description && <p className="text-sm text-muted">{c.category.description}</p>}
        <XpBar info={c.level} color={c.category.color} />
        <div className="text-xs text-muted">
          {c.xp} XP · อีก {c.level.next - c.xp} XP ถึง Level {c.level.level + 1}
        </div>
      </Card>

      <ol className="relative flex flex-col gap-3">
        {c.stages.map((v) => (
          <li key={v.stage.id} className={`rounded-2xl border p-4 ${v.status === "locked" ? "border-line/60 bg-card/40 opacity-70" : "border-line bg-card"}`}>
            <div className="mb-2 flex items-center gap-2">
              <span
                className="flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-bg"
                style={{ backgroundColor: v.status === "locked" ? "#2a3260" : c.category.color }}
              >
                {v.status === "passed" ? "✓" : v.index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="font-semibold">{v.stage.title}</div>
                {v.stage.description && <div className="text-xs text-muted">{v.stage.description}</div>}
              </div>
              {v.status === "locked" && <span title="ผ่านสอบขั้นก่อนหน้าเพื่อปลดล็อก">🔒</span>}
            </div>

            {v.lessons.length === 0 ? (
              <p className="text-xs text-muted">ยังไม่มีบทเรียนในขั้นนี้ ขอให้ Claude เขียนเพิ่มได้</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {v.lessons.map((l) => {
                  const inner = (
                    <>
                      <span>{LESSON_ICON[l.status]}</span>
                      <span className="min-w-0 flex-1 truncate">{l.lesson.title}</span>
                      <span className="shrink-0 text-xs text-muted">{l.best !== null ? `${l.best}%` : `${l.lesson.minutes} นาที`}</span>
                    </>
                  );
                  return (
                    <li key={l.lesson.id}>
                      {l.status === "locked" ? (
                        <div className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-muted">{inner}</div>
                      ) : (
                        <Link href={`/lesson/${l.lesson.id}`} className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm transition hover:bg-accent-soft">
                          {inner}
                        </Link>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {v.lessons.length > 0 && v.status !== "locked" && (
              <div className="mt-3 border-t border-line/60 pt-3">
                {v.examOpen || v.status === "passed" ? (
                  <Link
                    href={`/exam/${v.stage.id}`}
                    className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm font-semibold transition ${
                      v.status === "passed" ? "border border-line text-muted hover:text-ink" : "bg-gold text-bg hover:brightness-110"
                    }`}
                  >
                    📝 {v.status === "passed" ? `สอบผ่านแล้ว (${v.examBest ?? 0}%) สอบซ้ำได้` : `สอบท้ายขั้น (ต้องได้ ${v.stage.pass_percent}%)`}
                  </Link>
                ) : (
                  <div className="text-center text-xs text-muted">
                    📝 เรียนครบ {v.doneCount}/{v.lessons.length} บทแล้วจะสอบท้ายขั้นได้
                    {v.examBest !== null && ` · คะแนนสอบล่าสุดที่ดีที่สุด ${v.examBest}%`}
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
