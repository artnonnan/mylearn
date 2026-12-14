"use client";

import { useEffect } from "react";
import { titleFor } from "@/lib/levels";
import { useStore } from "@/lib/store";

export function LevelUpOverlay() {
  const s = useStore();
  const c = s.celebration;
  useEffect(() => {
    if (!c) return;
    const t = setTimeout(() => s.clearCelebration(), 6000);
    return () => clearTimeout(t);
  }, [c, s]);
  if (!c) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-bg/80 backdrop-blur-sm" onClick={() => s.clearCelebration()}>
      <div className="relative flex flex-col items-center gap-4 p-8 text-center">
        <div className="rays absolute top-1/2 left-1/2 -z-10 size-80 -translate-x-1/2 -translate-y-1/2 rounded-full" />
        <div className="pop text-3xl font-bold text-gold glow-gold">LEVEL UP!</div>
        {c.lines.map((l, i) => (
          <div key={l.label} className="pop flex items-center gap-3 rounded-2xl border border-line bg-panel px-5 py-3" style={{ animationDelay: `${0.15 * (i + 1)}s` }}>
            <span className="text-3xl">{l.icon}</span>
            <div className="text-left">
              <div className="text-sm text-muted">{l.label}</div>
              <div className="text-xl font-bold" style={{ color: l.color }}>
                Level {l.level} · {titleFor(l.level)}
              </div>
            </div>
          </div>
        ))}
        <div className="text-xs text-muted">แตะเพื่อปิด</div>
      </div>
    </div>
  );
}
