import type { LevelInfo } from "@/lib/levels";

export function XpBar({ info, color = "#fbbf24", thin = false }: { info: LevelInfo; color?: string; thin?: boolean }) {
  return (
    <div className={`w-full overflow-hidden rounded-full bg-line/60 ${thin ? "h-1.5" : "h-2.5"}`}>
      <div className="xp-fill h-full rounded-full" style={{ width: `${Math.max(3, Math.round(info.pct * 100))}%`, backgroundColor: color }} />
    </div>
  );
}

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-2xl border border-line bg-card/80 p-4 ${className}`}>{children}</div>;
}

export function Loading() {
  return (
    <div className="flex h-[60dvh] items-center justify-center">
      <div className="animate-pulse text-sm text-muted">กำลังโหลด…</div>
    </div>
  );
}

export function Empty({ icon, title, children }: { icon: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-16 text-center">
      <div className="text-5xl">{icon}</div>
      <div className="text-lg font-semibold">{title}</div>
      {children && <div className="max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}
