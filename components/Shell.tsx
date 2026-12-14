"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useStore } from "@/lib/store";
import { LevelUpOverlay } from "./LevelUpOverlay";
import { LoginScreen } from "./LoginScreen";
import { Loading } from "./ui";

const NAV = [
  { href: "/", label: "หน้าหลัก", icon: "🏠" },
  { href: "/review", label: "ทบทวน", icon: "🔁" },
  { href: "/requests", label: "ขอหัวข้อ", icon: "💡" },
];

export function Shell({ children }: { children: ReactNode }) {
  const s = useStore();
  const path = usePathname();

  if (s.auth === "checking") return <Loading />;
  if (s.auth === "out") return <LoginScreen />;

  const due = s.progress?.dueReviews ?? 0;

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/70 bg-bg/80 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-2">
          <Link href="/" className="shrink-0 text-base font-bold tracking-tight text-gold glow-gold">
            My<span className="text-ink">Learn</span>
          </Link>
          <nav className="flex min-w-0 flex-1 justify-end gap-1">
            {NAV.map((n) => {
              const active = n.href === "/" ? path === "/" : path.startsWith(n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  className={`relative flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-sm transition ${active ? "bg-accent-soft text-ink" : "text-muted hover:text-ink"}`}
                >
                  <span>{n.icon}</span>
                  <span className="hidden sm:inline">{n.label}</span>
                  {n.href === "/review" && due > 0 && (
                    <span className="absolute -top-1 -right-1 flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-bg">{due}</span>
                  )}
                </Link>
              );
            })}
          </nav>
          <button
            onClick={() => {
              if (confirm("ออกจากระบบในเครื่องนี้?")) void s.logout();
            }}
            className="shrink-0 rounded-lg px-2 py-1.5 text-xs text-muted hover:text-ink"
            title="ออกจากระบบ"
            aria-label="ออกจากระบบ"
          >
            🚪
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-3 pt-4 pb-24">
        {s.error && !s.data ? (
          <div className="rounded-2xl border border-danger/40 bg-danger/10 p-4 text-sm text-danger">
            โหลดข้อมูลไม่สำเร็จ: {s.error}{" "}
            <button className="underline" onClick={() => void s.refresh()}>
              ลองใหม่
            </button>
          </div>
        ) : !s.data || !s.progress ? (
          <Loading />
        ) : (
          children
        )}
      </main>

      <LevelUpOverlay />

      {s.toast && (
        <div className="float-up fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full border border-line bg-panel px-4 py-2 text-sm shadow-xl">{s.toast}</div>
      )}
    </>
  );
}
