// Creates (or finds) the Vercel project for MyLearn and sets its environment variables from
// GitHub Actions secrets. Run by .github/workflows/deploy-vercel.yml. Never prints a secret value.
//
//   node scripts/vercel-setup.mjs setup    → project + env vars, writes VERCEL_ORG_ID / VERCEL_PROJECT_ID to $GITHUB_ENV
//   node scripts/vercel-setup.mjs summary  → prints the production address to the job summary
import { appendFileSync } from "node:fs";

const API = "https://api.vercel.com";

/** Checks the inputs and returns the list of problems (empty when all is well). */
export function checkInputs(env) {
  const problems = [];
  if (!env.VERCEL_TOKEN) problems.push("VERCEL_TOKEN secret is missing");
  if (!env.NEXT_PUBLIC_SUPABASE_URL?.startsWith("https://")) problems.push("NEXT_PUBLIC_SUPABASE_URL must be an https address");
  if (!env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) problems.push("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is missing");
  if (!/^\d{4,12}$/.test(env.EDIT_PIN?.trim() ?? "")) problems.push("EDIT_PIN secret must be 4-12 digits");
  if ((env.MCP_SECRET?.trim().length ?? 0) < 24) problems.push("MCP_SECRET secret must be at least 24 characters");
  if (env.MYLEVEL_MCP_URL && !env.MYLEVEL_MCP_URL.trim().startsWith("https://")) problems.push("MYLEVEL_MCP_URL must be an https address");
  return problems;
}

/** The environment variables MyLearn needs on Vercel. Secrets are "sensitive" (write-only on Vercel). */
export function envVars(env) {
  const target = ["production", "preview"];
  const list = [
    { key: "NEXT_PUBLIC_SUPABASE_URL", value: env.NEXT_PUBLIC_SUPABASE_URL.trim(), type: "plain", target },
    { key: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", value: env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim(), type: "plain", target },
    { key: "EDIT_PIN", value: env.EDIT_PIN.trim(), type: "sensitive", target },
    { key: "MCP_SECRET", value: env.MCP_SECRET.trim(), type: "sensitive", target },
  ];
  if (env.MYLEVEL_MCP_URL?.trim()) list.push({ key: "MYLEVEL_MCP_URL", value: env.MYLEVEL_MCP_URL.trim(), type: "sensitive", target });
  if (env.MYLEVEL_ACTIVITY_TYPE?.trim()) list.push({ key: "MYLEVEL_ACTIVITY_TYPE", value: env.MYLEVEL_ACTIVITY_TYPE.trim(), type: "plain", target });
  if (env.SITE_URL?.trim()) list.push({ key: "SITE_URL", value: env.SITE_URL.trim(), type: "plain", target });
  return list;
}

function makeApi(env) {
  const team = env.VERCEL_TEAM_ID?.trim();
  return async function api(method, path, body) {
    const url = new URL(API + path);
    if (team) url.searchParams.set("teamId", team);
    const res = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${env.VERCEL_TOKEN}`, "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    let json = {};
    try { json = text ? JSON.parse(text) : {}; } catch { json = { raw: text.slice(0, 300) }; }
    return { status: res.status, ok: res.ok, json };
  };
}

const errorText = (r) => `${r.status} ${r.json?.error?.code ?? ""} ${r.json?.error?.message ?? r.json?.raw ?? ""}`.trim();

async function findOrCreateProject(api, name, repo) {
  const found = await api("GET", `/v9/projects/${encodeURIComponent(name)}`);
  if (found.ok) {
    console.log(`Found Vercel project "${name}"`);
    return found.json;
  }
  if (found.status !== 404) throw new Error(`Could not look up the project: ${errorText(found)}`);

  const withGit = await api("POST", "/v11/projects", { name, framework: "nextjs", gitRepository: { type: "github", repo } });
  if (withGit.ok) {
    console.log(`Created Vercel project "${name}", connected to ${repo} (pushes deploy automatically)`);
    return withGit.json;
  }
  console.log(`::warning::Could not connect ${repo} to Vercel (${errorText(withGit)}). Creating the project without Git; install the Vercel GitHub app to deploy on every push.`);
  const plain = await api("POST", "/v11/projects", { name, framework: "nextjs" });
  if (!plain.ok) throw new Error(`Could not create the project: ${errorText(plain)}`);
  console.log(`Created Vercel project "${name}"`);
  return plain.json;
}

async function setup(env) {
  const problems = checkInputs(env);
  if (problems.length) {
    for (const p of problems) console.log(`::error::${p}`);
    process.exit(1);
  }
  const api = makeApi(env);
  const name = env.VERCEL_PROJECT_NAME?.trim() || "mylearn";
  const project = await findOrCreateProject(api, name, env.GITHUB_REPOSITORY || "artnonnan/mylearn");

  const vars = envVars(env);
  const res = await api("POST", `/v10/projects/${project.id}/env?upsert=true`, vars);
  const failed = res.json?.failed ?? [];
  if (!res.ok || failed.length) {
    const why = failed.map((f) => `${f.error?.key ?? f.error?.envVarKey ?? "?"}: ${f.error?.code ?? ""} ${f.error?.message ?? ""}`);
    throw new Error(`Could not set environment variables: ${res.ok ? why.join("; ") : errorText(res)}`);
  }
  console.log(`Set ${vars.length} environment variables: ${vars.map((v) => v.key).join(", ")}`);

  if (env.GITHUB_ENV) appendFileSync(env.GITHUB_ENV, `VERCEL_ORG_ID=${project.accountId}\nVERCEL_PROJECT_ID=${project.id}\n`);
}

async function summary(env) {
  const api = makeApi(env);
  const r = await api("GET", `/v9/projects/${env.VERCEL_PROJECT_ID}`);
  if (!r.ok) throw new Error(`Could not read the project: ${errorText(r)}`);
  const aliases = r.json?.targets?.production?.alias ?? [];
  const lines = [
    "## MyLearn is deployed",
    "",
    ...(aliases.length ? aliases.map((a) => `- https://${a}`) : ["- (no production address found yet; check the Vercel dashboard)"]),
    "",
    "Claude connector: `https://<address above>/api/mcp/<MCP_SECRET>`",
  ];
  console.log(lines.join("\n"));
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const step = process.argv[2];
  const run = step === "setup" ? setup : step === "summary" ? summary : null;
  if (!run) {
    console.error("usage: node scripts/vercel-setup.mjs setup|summary");
    process.exit(2);
  }
  run(process.env).catch((e) => {
    console.log(`::error::${e.message}`);
    process.exit(1);
  });
}
