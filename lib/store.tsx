"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { fetchData, type Data } from "./data";
import { bangkokDate, computeProgress, type Progress } from "./progress";
import { db, getEditToken, must, setEditToken } from "./supabase";
import type { AttemptKind, SubmitResult } from "./types";

export type AuthState = "checking" | "out" | "in";

export type LevelUp = { label: string; icon: string; color: string; level: number };
export type Celebration = { id: number; lines: LevelUp[] };

export type Store = {
  auth: AuthState;
  data: Data | null;
  progress: Progress | null;
  today: string;
  error: string | null;
  toast: string | null;
  notify: (msg: string) => void;
  celebration: Celebration | null;
  clearCelebration: () => void;
  login: (pin: string, remember: boolean) => Promise<string | null>;
  logout: () => Promise<void>;
  refresh: () => Promise<Data | null>;
  submit: (kind: AttemptKind, ref: string | null, answers: { question_id: string; chosen: number }[]) => Promise<SubmitResult | null>;
  requestTopic: (text: string) => Promise<boolean>;
};

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

/** Only for pages shown after login: data and progress are loaded. */
export function useLoaded(): Store & { data: Data; progress: Progress } {
  const s = useStore();
  if (!s.data || !s.progress) throw new Error("data not loaded");
  return s as Store & { data: Data; progress: Progress };
}

const TOKEN_KEY = "mylearnToken";

// A remembered login lives in localStorage (the server slides it 180 days).
// Otherwise it lives in sessionStorage (gone when the browser closes, the server ends it after 12 hours).
function storeToken(token: string | null, remember = true) {
  try {
    localStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_KEY);
    if (token) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, token);
  } catch {}
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function levelUps(before: Progress, after: Progress): LevelUp[] {
  const lines: LevelUp[] = [];
  if (after.overall.level > before.overall.level) lines.push({ label: "Level รวม", icon: "⭐", color: "#fbbf24", level: after.overall.level });
  for (const c of after.categories) {
    const prev = before.categories.find((p) => p.category.id === c.category.id);
    if (prev && c.level.level > prev.level.level) lines.push({ label: c.category.name, icon: c.category.icon, color: c.category.color, level: c.level.level });
  }
  return lines;
}

/** Asks the server to log new first passes into My Level. Quiet: the site works the same without it. */
function syncMyLevel() {
  const token = getEditToken();
  if (!token) return;
  void fetch("/api/mylevel-sync", { method: "POST", headers: { "x-edit-token": token } }).catch(() => {});
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthState>("checking");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [celebration, setCelebration] = useState<Celebration | null>(null);
  const [today, setToday] = useState(() => bangkokDate());
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const authRef = useRef<AuthState>("checking");
  authRef.current = auth;

  const dropSession = useCallback(() => {
    setEditToken(null);
    storeToken(null);
    setData(null);
    setAuth("out");
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const refresh = useCallback(async (): Promise<Data | null> => {
    if (authRef.current !== "in") return null;
    setToday(bangkokDate());
    try {
      const [name, next] = await Promise.all([
        db()
          .rpc("check_edit_session")
          .then(({ data: n }) => (typeof n === "string" && n ? n : null)),
        fetchData(db()),
      ]);
      if (!name) {
        dropSession();
        return null;
      }
      setData(next);
      setError(null);
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return null;
    }
  }, [dropSession]);

  useEffect(() => {
    const token = readToken();
    if (!token) {
      setAuth("out");
      return;
    }
    setEditToken(token);
    db()
      .rpc("check_edit_session")
      .then(({ data: name, error: err }) => {
        if (typeof name === "string" && name) {
          authRef.current = "in";
          setAuth("in");
          void refresh().then(() => syncMyLevel());
        } else if (err) {
          // Network or server trouble: keep the token and let the person retry.
          setError(err.message);
          setAuth("out");
        } else dropSession();
      });
  }, [dropSession, refresh]);

  useEffect(() => {
    if (auth !== "in") return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [auth, refresh]);

  const progress = useMemo(() => (data ? computeProgress(data, today) : null), [data, today]);

  const store: Store = {
    auth,
    data,
    progress,
    today,
    error,
    toast,
    notify,
    celebration,
    clearCelebration: () => setCelebration(null),
    refresh,
    login: async (pin, remember) => {
      const attempt = async () => {
        const { data: res, error: err } = await db().rpc("login_owner", { p_pin: pin, p_remember: remember });
        if (err) return { ok: false, error: err.message } as { ok: boolean; token?: string; error?: string };
        return res as { ok: boolean; token?: string; error?: string };
      };
      let r = await attempt();
      if (!r.ok) {
        // First sign-in: the database has no PIN yet. The server stores this PIN if it equals EDIT_PIN.
        const { data: isSet } = await db().rpc("pin_is_set");
        if (isSet === false) {
          const first = await fetch("/api/first-pin", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ pin }),
          }).then((x) => x.json() as Promise<{ ok: boolean; error?: string }>).catch(() => ({ ok: false, error: "เชื่อมต่อไม่ได้" }));
          if (!first.ok) return first.error ?? "ตั้ง PIN ครั้งแรกไม่สำเร็จ";
          r = await attempt();
        }
      }
      if (!r.ok || !r.token) return r.error ?? "เข้าสู่ระบบไม่สำเร็จ";
      setEditToken(r.token);
      storeToken(r.token, remember);
      setError(null);
      authRef.current = "in";
      setAuth("in");
      await refresh();
      syncMyLevel();
      return null;
    },
    logout: async () => {
      await db().rpc("logout_edit");
      dropSession();
    },
    submit: async (kind, ref, answers) => {
      try {
        const before = progress;
        const res = must(await db().rpc("submit_attempt", { p_kind: kind, p_ref: ref, p_answers: answers })) as SubmitResult;
        const next = await refresh();
        if (before && next) {
          const lines = levelUps(before, computeProgress(next, bangkokDate()));
          if (lines.length) setCelebration({ id: Date.now(), lines });
        }
        if (res.first_pass) syncMyLevel();
        return res;
      } catch (e) {
        notify(`ส่งคำตอบไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      }
    },
    requestTopic: async (text) => {
      try {
        must(await db().from("topic_requests").insert({ text }).select("id"));
        notify("บันทึกหัวข้อแล้ว");
        await refresh();
        return true;
      } catch (e) {
        notify(`บันทึกไม่สำเร็จ: ${e instanceof Error ? e.message : String(e)}`);
        return false;
      }
    },
  };

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}
