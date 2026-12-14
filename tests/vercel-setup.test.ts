import { describe, expect, it } from "vitest";
import { checkInputs, envVars } from "../scripts/vercel-setup.mjs";

const good = {
  VERCEL_TOKEN: "tok",
  NEXT_PUBLIC_SUPABASE_URL: "https://tomygwmzrogdxhuyqxrr.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_x",
  EDIT_PIN: "123456",
  MCP_SECRET: "a".repeat(24),
};

describe("Vercel setup", () => {
  it("accepts complete inputs", () => {
    expect(checkInputs(good)).toEqual([]);
  });

  it("names every missing or weak secret", () => {
    const problems = checkInputs({ ...good, VERCEL_TOKEN: "", EDIT_PIN: "12ab", MCP_SECRET: "short", MYLEVEL_MCP_URL: "http://x" });
    expect(problems).toHaveLength(4);
    expect(problems.join(" ")).toMatch(/VERCEL_TOKEN.*EDIT_PIN.*MCP_SECRET.*MYLEVEL_MCP_URL/);
  });

  it("keeps secrets sensitive and only adds optional values that are set", () => {
    const vars = envVars({ ...good, MYLEVEL_MCP_URL: " https://mylevel.example/api/mcp/s ", MYLEVEL_ACTIVITY_TYPE: "" });
    expect(vars.map((v) => v.key)).toEqual([
      "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "EDIT_PIN", "MCP_SECRET", "MYLEVEL_MCP_URL",
    ]);
    for (const v of vars) expect(v.type).toBe(v.key.startsWith("NEXT_PUBLIC_") ? "plain" : "sensitive");
    expect(vars.find((v) => v.key === "MYLEVEL_MCP_URL")!.value).toBe("https://mylevel.example/api/mcp/s");
    expect(vars.every((v) => v.target.join() === "production,preview")).toBe(true);
  });
});
