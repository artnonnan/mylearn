// Level L needs base × L × (L − 1) / 2 XP in total, so each Level asks for `base` more than the last.
// Category Levels and the overall Level use different bases so the overall Level moves slower.

export const CATEGORY_BASE = 100;
export const OVERALL_BASE = 150;

export type LevelInfo = {
  level: number;
  xp: number;
  /** XP needed in total to reach this Level */
  floor: number;
  /** XP needed in total to reach the next Level */
  next: number;
  /** 0..1 progress from this Level to the next */
  pct: number;
};

export const xpForLevel = (level: number, base: number) => (base * level * (level - 1)) / 2;

export function levelFromXp(xp: number, base: number): LevelInfo {
  const safe = Math.max(0, Math.floor(xp));
  let level = Math.max(1, Math.floor((1 + Math.sqrt(1 + (8 * safe) / base)) / 2));
  while (xpForLevel(level + 1, base) <= safe) level++;
  while (level > 1 && xpForLevel(level, base) > safe) level--;
  const floor = xpForLevel(level, base);
  const next = xpForLevel(level + 1, base);
  return { level, xp: safe, floor, next, pct: (safe - floor) / (next - floor) };
}

export const TITLES: [number, string][] = [
  [1, "ผู้เริ่มต้น"],
  [3, "นักเรียนรู้"],
  [6, "ผู้ฝึกฝน"],
  [10, "ผู้รอบรู้"],
  [15, "ผู้เชี่ยวชาญ"],
  [21, "ปราชญ์"],
];

export function titleFor(level: number): string {
  let out = TITLES[0][1];
  for (const [min, name] of TITLES) if (level >= min) out = name;
  return out;
}
