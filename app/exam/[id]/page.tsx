"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Quiz } from "@/components/Quiz";
import { Empty } from "@/components/ui";
import { examQuestions } from "@/lib/progress";
import { useLoaded } from "@/lib/store";

export default function ExamPage() {
  const { id } = useParams<{ id: string }>();
  const s = useLoaded();
  const [round, setRound] = useState(0);
  const [started, setStarted] = useState(false);

  const found = useMemo(() => {
    for (const c of s.progress.categories) {
      const v = c.stages.find((x) => x.stage.id === id);
      if (v) return { c, v };
    }
    return null;
  }, [s.progress, id]);

  // A new random set each round, fixed for the round.
  const questions = useMemo(
    () => examQuestions(s.data, id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, round],
  );

  if (!found) return <Empty icon="🤔" title="ไม่พบขั้นนี้" />;
  const { c, v } = found;
  const back = (
    <Link href={`/c/${c.category.slug}`} className="text-sm text-muted hover:text-ink">
      ‹ {c.category.icon} {c.category.name}
    </Link>
  );

  if (!v.examOpen && v.status !== "passed")
    return (
      <div className="flex flex-col gap-4">
        {back}
        <Empty icon="🔒" title="ยังสอบขั้นนี้ไม่ได้">
          {v.status === "locked" ? "ต้องสอบผ่านขั้นก่อนหน้าก่อน" : `เรียนให้ครบทุกบทก่อน (ตอนนี้ ${v.doneCount}/${v.lessons.length})`}
        </Empty>
      </div>
    );

  return (
    <div className="flex flex-col gap-4">
      {back}
      <header>
        <div className="text-xs" style={{ color: c.category.color }}>
          สอบท้ายขั้น {v.index + 1}
        </div>
        <h1 className="mt-1 text-2xl font-bold">{v.stage.title}</h1>
      </header>

      {!started ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-line bg-card p-5 text-sm leading-relaxed">
          <div>📝 {questions.length} ข้อ สุ่มจากทุกบทในขั้นนี้</div>
          <div>🎯 ต้องได้ {v.stage.pass_percent}% ขึ้นไปจึงผ่าน และปลดล็อกขั้นต่อไป</div>
          <div>🙈 จะเห็นเฉลยตอนส่งคำตอบแล้วเท่านั้น ย้อนกลับไปแก้ข้อก่อนหน้าได้</div>
          <div>⭐ ผ่านครั้งแรกได้ 100 XP บวก 5 XP ต่อข้อที่ถูก</div>
          {v.status === "passed" && <div className="text-muted">เคยผ่านแล้ว สอบซ้ำเพื่อทบทวนได้ แต่ไม่ได้ XP เพิ่ม</div>}
          <button onClick={() => setStarted(true)} className="mt-2 h-12 rounded-xl bg-gold font-semibold text-bg transition hover:brightness-110">
            เริ่มสอบ
          </button>
        </div>
      ) : (
        <Quiz
          key={round}
          questions={questions}
          mode="exam"
          submit={(answers) => s.submit("exam", v.stage.id, answers)}
          after={(r) => (
            <div className="flex gap-2">
              <Link href={`/c/${c.category.slug}`} className="flex h-12 flex-1 items-center justify-center rounded-xl border border-line text-sm">
                ดูเส้นทาง
              </Link>
              {!r.passed && (
                <button onClick={() => setRound((n) => n + 1)} className="h-12 flex-1 rounded-xl bg-gold font-semibold text-bg">
                  สอบใหม่ (สุ่มข้อใหม่)
                </button>
              )}
            </div>
          )}
        />
      )}
    </div>
  );
}
