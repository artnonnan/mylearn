"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Quiz } from "@/components/Quiz";
import { Empty } from "@/components/ui";
import { dueQuestions } from "@/lib/progress";
import { useLoaded } from "@/lib/store";

export default function ReviewPage() {
  const s = useLoaded();
  const [round, setRound] = useState(0);
  const questions = useMemo(
    () => dueQuestions(s.data, s.today),
    // Fixed for the round, so the list does not change under the person while they answer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [round],
  );
  const p = s.progress;

  if (!questions.length)
    return (
      <Empty icon="🌤️" title="วันนี้ไม่มีข้อให้ทบทวน">
        ข้อที่ตอบผิดจะกลับมาที่นี่ในวันถัดไป แล้วเว้นระยะห่างขึ้นเรื่อย ๆ (1, 2, 4, 7 และ 15 วัน) จนจำได้
        <div className="mt-3">
          รอทบทวน {p.waitingReviews} ข้อ · จำได้แล้ว {p.learnedReviews} ข้อ
        </div>
        <div className="mt-4">
          <Link href="/" className="text-gold underline">
            กลับหน้าหลัก
          </Link>
        </div>
      </Empty>
    );

  return (
    <div className="flex flex-col gap-4">
      <header>
        <h1 className="text-2xl font-bold">ทบทวน</h1>
        <p className="text-sm text-muted">ตอบถูกแล้วจะเว้นระยะห่างขึ้น ตอบผิดจะกลับมาพรุ่งนี้ ข้อละ 2 XP</p>
      </header>
      <Quiz
        key={round}
        questions={questions}
        mode="instant"
        submit={(answers) => s.submit("review", null, answers)}
        after={() => (
          <div className="flex gap-2">
            <Link href="/" className="flex h-12 flex-1 items-center justify-center rounded-xl border border-line text-sm">
              หน้าหลัก
            </Link>
            {s.progress.dueReviews > 0 && (
              <button onClick={() => setRound((n) => n + 1)} className="h-12 flex-1 rounded-xl bg-gold font-semibold text-bg">
                ทบทวนต่อ ({s.progress.dueReviews})
              </button>
            )}
          </div>
        )}
      />
    </div>
  );
}
