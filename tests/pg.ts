import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import type { TableReader } from "@/lib/data";

export const MIGRATIONS_DIR = join(import.meta.dirname, "..", "supabase", "migrations");

export function migrationFiles(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort();
}

/** An in-process Postgres set up like a Supabase project (anon role, extensions schema). */
export async function supabaseLikeDb(): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon nologin;
    create role authenticated nologin;
    create schema extensions;
    create extension pgcrypto schema extensions;
    grant usage on schema public, extensions to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;
    alter database template1 set search_path = public, extensions;
    set search_path = public, extensions;
  `);
  return db;
}

export async function migrate(db: PGlite): Promise<string[]> {
  await db.exec("create table if not exists _migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await db.query<{ name: string }>("select name from _migrations")).rows.map((r) => r.name));
  const applied: string[] = [];
  for (const file of migrationFiles()) {
    if (done.has(file)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(join(MIGRATIONS_DIR, file), "utf8"));
      await tx.query("insert into _migrations (name) values ($1)", [file]);
    });
    applied.push(file);
  }
  return applied;
}

export async function asRole<T>(db: PGlite, role: "anon" | "postgres", token: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query("select set_config('request.headers', $1, false)", [JSON.stringify(token ? { "x-edit-token": token } : {})]);
  await db.exec(role === "anon" ? "set role anon" : "reset role");
  try {
    return await fn();
  } finally {
    await db.exec("reset role");
    await db.query("select set_config('request.headers', '{}', false)");
  }
}

export async function setPin(db: PGlite, pin: string): Promise<void> {
  await db.query("select private.set_pin($1)", [pin]);
}

/** Calls a public function with named arguments, like supabase.rpc(). */
export async function rpc<T = unknown>(db: PGlite, name: string, args: Record<string, unknown> = {}): Promise<T> {
  const keys = Object.keys(args);
  const params = keys.map((k, i) => `${k} => $${i + 1}`).join(", ");
  const values = keys.map((k) => {
    const v = args[k];
    return v !== null && typeof v === "object" ? JSON.stringify(v) : v;
  });
  const res = await db.query<Record<string, unknown>>(`select * from public.${name}(${params})`, values);
  if (res.fields.length === 1 && res.fields[0].name === name) {
    return res.rows[0]?.[name] as T;
  }
  return res.rows as T;
}

/** Signs in as the owner and returns the session token. */
export async function ownerToken(db: PGlite, pin = "246810"): Promise<string> {
  await setPin(db, pin);
  return asRole(db, "anon", null, async () => {
    const out = await rpc<{ ok: boolean; token: string; error?: string }>(db, "login_owner", { p_pin: pin, p_remember: true });
    if (!out.ok) throw new Error(out.error ?? "login failed");
    return out.token;
  });
}

/** Runs fn as the signed-in owner (anon role + session token), like the website does. */
export function asOwner<T>(db: PGlite, token: string, fn: () => Promise<T>): Promise<T> {
  return asRole(db, "anon", token, fn);
}

/** Reads tables the way lib/data.ts reads them through Supabase. */
export function pgReader(db: PGlite): TableReader {
  return async (table, columns, order) => (await db.query<Record<string, unknown>>(`select ${columns} from public.${table} order by ${order}`)).rows;
}
