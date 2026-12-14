import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** True when the PIN typed on the login page equals EDIT_PIN. */
export function matchesEditPin(typed: string, editPin: string | undefined): boolean {
  if (!editPin?.trim()) return false;
  return timingSafeEqual(digest(typed.trim()), digest(editPin.trim()));
}
