"use client";

import { useMemo, useState, type ReactNode } from "react";
import { shuffledChoices } from "@/lib/progress";
import type { Question, SubmitResult } from "@/lib/types";

type Props = {
  questions: Question[];
  /** instant: shows right or wrong after each answer (lessons, review). exam: shows results only at the end. */
  mode: "instant" | "exam";
  submit: (answers: { question_id: string; chosen: number }[]) => Promise<SubmitResult | null>;
  /** what to show under the result, like "next lesson" or "try again" */
  after: (result: SubmitResult) => ReactNode;
};

const LETTERS = ["ก", "ข", "ค", "ง", "จ", "ฉ"];

export function Quiz({ questions, mode, submit, after }: Props) {
  // Choice order is shuffled once per question, so the right answer is not always in the same place.
  const orders = useMemo(() => new Map(questions.map((q) => [q.id, shuffledChoices(q)])), [questions]);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<Record<string, number>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SubmitResult | null>(null);

  const q = questions[index];
  const last = index === questions.length - 1;
  const answeredAll = questions.every((x) => chosen[x.id] !== undefined);

  const send = async () => {
    setBusy(true);
    const res = await submit(questions.map((x) => ({ question_id: x.id, chosen: chosen[x.id] ?? -1 })));
    setBusy(false);
    if (res) {
      setResult(res);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  if (result) return <QuizResult result={result} questions={questions} after={after(result)} />;
  if (!q) return null;

  const pick = (i: number) => {
    if (mode === "instant" && revealed[q.id]) return;
    setChosen((c) => ({ ...c, [q.id]: i }));
    if (mode === "instant") setRevealed((r) => ({ ...r, [q.id]: true }));
  };

  const isRevealed = mode === "instant" && revealed[q.id];
  const mine = chosen[q.id];

  return (
    <div className="float-up" key={q.id}>
      <div className="mb-3 flex items-center gap-2 text-xs text-muted">
        <span>
          ข้อ {index + 1} / {questions.length}
        </span>
        <div className="flex flex-1 gap-1">
          {questions.map((x, i) => (
            <button
              key={x.id}
              onClick={() => mode === "exam" && setIndex(i)}
              disabled={mode !== "exam"}
              aria-label={`ข้อ ${i + 1}`}
              className={`h-1.5 flex-1 rounded-full ${
                i === index ? "bg-gold" : chosen[x.id] !== undefined ? (mode === "instant" ? (chosen[x.id] === x.answer ? "bg-ok" : "bg-danger") : "bg-accent") : "bg-line"
              }`}
            />
          ))}
        </div>
      </div>

      <h2 className="mb-4 text-lg leading-relaxed font-semibold whitespace-pre-line">{q.prompt}</h2>

      <div className="flex flex-col gap-2">
        {orders.get(q.id)!.map((c, i) => {
          const selected = mine === c.index;
          let tone = selected ? "border-accent bg-accent-soft" : "border-line bg-card hover:border-accent/60";
          if (isRevealed) {
            if (c.index === q.answer) tone = "border-ok bg-ok/15";
            else if (selected) tone = "border-danger bg-danger/15";
            else tone = "border-line bg-card opacity-60";
          }
          return (
            <button key={c.index} onClick={() => pick(c.index)} className={`flex items-start gap-3 rounded-xl border p-3 text-left transition active:scale-[0.99] ${tone}`}>
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-line text-xs text-muted">{LETTERS[i]}</span>
              <span className="leading-relaxed">{c.text}</span>
            </button>
          );
        })}
      </div>

      {isRevealed && (
        <div className={`float-up mt-4 rounded-xl border p-3 text-sm leading-relaxed ${mine === q.answer ? "border-ok/40 bg-ok/10" : "border-danger/40 bg-danger/10"}`}>
          <div className="mb-1 font-semibold">{mine === q.answer ? "✅ ถูกต้อง" : "❌ ยังไม่ถูก"}</div>
          {q.explanation}
        </div>
      )}

      <div className="mt-6 flex gap-2">
        {mode === "exam" && index > 0 && (
          <button onClick={() => setIndex(index - 1)} className="h-12 rounded-xl border border-line px-4 text-sm text-muted hover:text-ink">
            ย้อนกลับ
          </button>
        )}
        {!last ? (
          <button
            onClick={() => setIndex(index + 1)}
            disabled={mine === undefined}
            className="h-12 flex-1 rounded-xl bg-gold font-semibold text-bg transition hover:brightness-110 disabled:opacity-40"
          >
            ข้อต่อไป
          </button>
        ) : (
          <button
            onClick={() => void send()}
            disabled={busy || !answeredAll}
            className="h-12 flex-1 rounded-xl bg-gold font-semibold text-bg transition hover:brightness-110 disabled:opacity-40"
          >
            {busy ? "กำลังตรวจ…" : mode === "exam" ? "ส่งคำตอบ" : "ดูผล"}
          </button>
        )}
      </div>
      {mode === "exam" && last && !answeredAll && <p className="mt-2 text-center text-xs text-muted">ยังมีข้อที่ไม่ได้ตอบ แตะแถบด้านบนเพื่อกลับไปตอบ</p>}
    </div>
  );
}

function QuizResult({ result, questions, after }: { result: SubmitResult; questions: Question[]; after: ReactNode }) {
  const byId = new Map(questions.map((q) => [q.id, q]));
  const wrong = result.results.filter((r) => !r.correct);
  const percent = result.total ? Math.round((result.score * 100) / result.total) : 0;
  const isReview = result.kind === "review";
  return (
    <div className="float-up flex flex-col gap-4">
      <div className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-card p-6 text-center">
        <div className="text-5xl">{isReview ? "🔁" : result.passed ? "🎉" : "💪"}</div>
        <div className="text-3xl font-bold">
          {result.score}/{result.total}
        </div>
        {!isReview && (
          <div className={`text-sm font-semibold ${result.passed ? "text-ok" : "text-danger"}`}>
            {result.passed ? "ผ่าน" : `ยังไม่ผ่าน (ต้องได้ ${result.need_percent}% ได้ ${percent}%)`}
          </div>
        )}
        {result.xp > 0 ? (
          <div className="pop text-xl font-bold text-gold glow-gold">+{result.xp} XP</div>
        ) : !isReview && result.passed ? (
          <div className="text-xs text-muted">เคยผ่านแล้ว รอบนี้ไม่ได้ XP เพิ่ม</div>
        ) : null}
        {wrong.length > 0 && <div className="text-xs text-muted">ข้อที่ผิดจะกลับมาให้ทบทวนพรุ่งนี้</div>}
      </div>

      {after}

      {wrong.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold text-muted">ข้อที่ผิด</h3>
          {wrong.map((r) => {
            const q = byId.get(r.question_id);
            if (!q) return null;
            return (
              <div key={r.question_id} className="rounded-xl border border-line bg-card p-3 text-sm leading-relaxed">
                <div className="mb-2 font-semibold">{q.prompt}</div>
                {r.chosen >= 0 && <div className="text-danger">คุณตอบ: {q.choices[r.chosen]}</div>}
                <div className="text-ok">คำตอบ: {q.choices[r.answer]}</div>
                {r.explanation && <div className="mt-2 text-muted">{r.explanation}</div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
