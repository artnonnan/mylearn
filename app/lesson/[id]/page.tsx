"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Markdown } from "@/components/Markdown";
import { Quiz } from "@/components/Quiz";
import { Empty } from "@/components/ui";
import { useLoaded } from "@/lib/store";

export default function LessonPage() {
  const { id } = useParams<{ id: string }>();
  const s = useLoaded();
  const [step, setStep] = useState<"read" | "quiz">("read");
  const [round, setRound] = useState(0);

  const found = useMemo(() => {
    for (const c of s.progress.categories)
      for (const v of c.stages) {
        const i = v.lessons.findIndex((l) => l.lesson.id === id);
        if (i >= 0) return { c, v, l: v.lessons[i], i };
      }
    return null;
  }, [s.progress, id]);

  // Freeze the questions for this round so a refresh after submitting does not reshuffle them.
  const questions = useMemo(
    () => s.data.questions.filter((q) => q.lesson_id === id && !q.archived),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [id, round],
  );

  if (!found) return <Empty icon="🤔" title="ไม่พบบทเรียนนี้" />;
  const { c, v, l, i } = found;

  if (l.status === "locked")
    return (
      <Empty icon="🔒" title="บทนี้ยังล็อกอยู่">
        {v.status === "locked" ? "ต้องสอบผ่านขั้นก่อนหน้าก่อน" : "เรียนบทก่อนหน้าให้ผ่านก่อน"}
        <div className="mt-4">
          <Link href={`/c/${c.category.slug}`} className="text-gold underline">
            กลับไปที่ {c.category.name}
          </Link>
        </div>
      </Empty>
    );

  return (
    <div className="flex flex-col gap-4">
      <Link href={`/c/${c.category.slug}`} className="text-sm text-muted hover:text-ink">
        ‹ {c.category.icon} {c.category.name} · {v.stage.title}
      </Link>

      <header>
        <div className="text-xs" style={{ color: c.category.color }}>
          บทที่ {i + 1} · {l.lesson.minutes} นาที {l.status === "done" && "· ✅ ผ่านแล้ว"}
        </div>
        <h1 className="mt-1 text-2xl leading-snug font-bold">{l.lesson.title}</h1>
        {l.lesson.summary && <p className="mt-1 text-sm text-muted">{l.lesson.summary}</p>}
      </header>

      {step === "read" ? (
        <>
          <article className="rounded-2xl border border-line bg-card/60 p-4 sm:p-6">
            <Markdown>{l.lesson.body}</Markdown>
          </article>
          {questions.length > 0 ? (
            <button
              onClick={() => {
                setStep("quiz");
                window.scrollTo({ top: 0 });
              }}
              className="h-12 rounded-xl bg-gold font-semibold text-bg transition hover:brightness-110"
            >
              ทำควิซ {questions.length} ข้อ (ผ่าน 70%)
            </button>
          ) : (
            <p className="text-center text-sm text-muted">บทนี้ยังไม่มีควิซ</p>
          )}
        </>
      ) : (
        <>
          <button onClick={() => setStep("read")} className="self-start text-xs text-muted underline hover:text-ink">
            กลับไปอ่านบทเรียน
          </button>
          <Quiz
            key={round}
            questions={questions}
            mode="instant"
            submit={(answers) => s.submit("lesson", l.lesson.id, answers)}
            after={(r) => <LessonNext passed={r.passed} categorySlug={c.category.slug} retry={() => setRound((n) => n + 1)} reread={() => setStep("read")} />}
          />
        </>
      )}
    </div>
  );
}

function LessonNext({ passed, categorySlug, retry, reread }: { passed: boolean; categorySlug: string; retry: () => void; reread: () => void }) {
  const s = useLoaded();
  const c = s.progress.categories.find((x) => x.category.slug === categorySlug);
  const next = c?.next;
  if (!passed)
    return (
      <div className="flex gap-2">
        <button onClick={reread} className="h-12 flex-1 rounded-xl border border-line text-sm">
          อ่านอีกรอบ
        </button>
        <button onClick={retry} className="h-12 flex-1 rounded-xl bg-gold font-semibold text-bg">
          ทำควิซใหม่
        </button>
      </div>
    );
  return (
    <div className="flex gap-2">
      <Link href={`/c/${categorySlug}`} className="flex h-12 flex-1 items-center justify-center rounded-xl border border-line text-sm">
        ดูเส้นทาง
      </Link>
      {next && (
        <Link
          href={next.kind === "lesson" ? `/lesson/${next.lesson.id}` : `/exam/${next.stage.id}`}
          className="flex h-12 flex-1 items-center justify-center rounded-xl bg-gold font-semibold text-bg"
        >
          {next.kind === "lesson" ? "บทต่อไป ›" : "ไปสอบท้ายขั้น ›"}
        </Link>
      )}
    </div>
  );
}
