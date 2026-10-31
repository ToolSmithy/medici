/** Date display honouring the user's D/M/Y ↔ M/D/Y setting. */
import type { Settings } from "../data/types";

export const localeFor = (fmt: Settings["dateFormat"]) =>
  fmt === "mdy" ? "en-US" : "en-AU";

/** '2026-07-01' -> '1/7/26' (dmy) or '7/1/26' (mdy). */
export function fmtDate(iso: string, fmt: Settings["dateFormat"]): string {
  const s = (iso || "").slice(0, 10);
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return iso || "";
  const [, y, mo, d] = m;
  const yy = y.slice(2);
  return fmt === "mdy"
    ? `${Number(mo)}/${Number(d)}/${yy}`
    : `${Number(d)}/${Number(mo)}/${yy}`;
}
