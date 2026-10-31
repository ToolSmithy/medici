/** Landmark engine — faithful port of V7 ph_model's rules system.
 *  - "anniversary": fires on every membership anniversary (from the
 *    patron's SINCE date) from year `value` onward, `warnDays` before
 *    the date, until acknowledged; acknowledging also covers that
 *    rule's earlier years so nothing older resurfaces.
 *  - "lifetime": fires once when the lifetime total crosses $value.
 *  - "months":   fires once when months PAID crosses value.
 *  Self-healing baseline: an anniversary already long past (>45 days)
 *  the FIRST time it is ever computed (e.g. the API reports earlier
 *  join dates than the CSV did) is silently acknowledged instead of
 *  flooding the list. */
import type { LandmarkRule, Patron } from "../data/types";
import { isActive, monthsPaid } from "./core";

export const ANNIV_WARN_DAYS = 30;
export const ANNIV_BASELINE_GRACE = 45;

export interface LandmarkHit {
  key: string;             // patronId::lid
  patronId: string;
  ruleId: string;
  lid: string;             // ruleId, or ruleId-N for anniversaries
  label: string;
  action: string;
  detail: string;
  /** anniversaries: days since the date (negative = upcoming) */
  daysPast: number;
  weight: number;
}

const addYears = (d: Date, n: number): Date => {
  const out = new Date(d);
  out.setFullYear(out.getFullYear() + n);
  if (out.getMonth() !== d.getMonth()) out.setDate(28);  // 29 Feb
  return out;
};

const dayDiff = (a: Date, b: Date) =>
  Math.round((a.getTime() - b.getTime()) / 86400000);

export const ruleApplies = (r: LandmarkRule, p: Patron) =>
  !r.tiers?.length || r.tiers.includes(p.tier);

export function computeLandmarks(
  patrons: Patron[],
  rules: LandmarkRule[],
  acks: Record<string, string>,
  today = new Date(),
): LandmarkHit[] {
  const out: (LandmarkHit & { lifetime: number; pname: string })[] = [];
  for (const r of rules) {
    if (!r.active) continue;
    for (const p of patrons) {
      if (!isActive(p) || !ruleApplies(r, p)) continue;
      if (r.trigger === "anniversary") {
        const since = new Date((p.since || "").slice(0, 10) + "T12:00");
        if (Number.isNaN(since.getTime())) continue;
        const warn = r.warnDays || ANNIV_WARN_DAYS;
        const n = Math.floor((dayDiff(today, since) + warn) / 365.25);
        if (n < Math.max(1, r.value)) continue;
        const lid = `${r.id}-${n}`;
        const key = `${p.id}::${lid}`;
        if (acks[key]) continue;
        const anniv = addYears(since, n);
        const delta = dayDiff(anniv, today);
        const when = delta > 0 ? `in ${delta} days`
          : delta === 0 ? "TODAY!" : `${-delta} days ago`;
        out.push({
          key, patronId: p.id, ruleId: r.id, lid,
          label: r.name && r.name !== "Membership anniversary"
            ? `${n}-year ${r.name}` : `${n}-year anniversary`,
          action: r.action,
          detail: `${anniv.toISOString().slice(0, 10)} (${when})`,
          daysPast: -delta, weight: n * 100,
          lifetime: p.lifetime || 0, pname: p.name.toLowerCase(),
        });
      } else if (r.trigger === "lifetime") {
        if ((p.lifetime || 0) < r.value) continue;
        const key = `${p.id}::${r.id}`;
        if (acks[key]) continue;
        out.push({
          key, patronId: p.id, ruleId: r.id, lid: r.id,
          label: r.name || `$${r.value.toLocaleString()} lifetime club`,
          action: r.action,
          detail: `crossed $${r.value.toLocaleString()} — now `
            + `$${(p.lifetime || 0).toFixed(2)}`,
          daysPast: 0, weight: r.value,
          lifetime: p.lifetime || 0, pname: p.name.toLowerCase(),
        });
      } else {
        const months = monthsPaid(p);
        if (months < r.value) continue;
        const key = `${p.id}::${r.id}`;
        if (acks[key]) continue;
        out.push({
          key, patronId: p.id, ruleId: r.id, lid: r.id,
          label: r.name || `${r.value} months paid`,
          action: r.action,
          detail: `crossed ${r.value} months paid — now ${months}`,
          daysPast: 0, weight: r.value * 40,
          lifetime: p.lifetime || 0, pname: p.name.toLowerCase(),
        });
      }
    }
  }
  out.sort((a, b) => b.weight - a.weight
    || b.lifetime - a.lifetime
    || (a.pname < b.pname ? -1 : a.pname > b.pname ? 1 : 0));
  return out.map(({ lifetime: _l, pname: _n, ...hit }) => hit);
}

/** Ack a landmark; anniversary acks also cover that rule's earlier
 *  years for the patron. Returns the new acks record. */
export function acknowledgeLandmark(
  acks: Record<string, string>, hit: LandmarkHit,
  rules: LandmarkRule[], today = new Date(),
): Record<string, string> {
  const next = { ...acks };
  const stamp = today.toISOString().slice(0, 10);
  next[hit.key] = stamp;
  const rule = rules.find((r) => r.id === hit.ruleId);
  if (rule?.trigger === "anniversary") {
    const m = new RegExp(`^${hit.ruleId}-(\\d+)$`).exec(hit.lid);
    if (m) {
      for (let i = 1; i <= Number(m[1]); i++) {
        next[`${hit.patronId}::${hit.ruleId}-${i}`] = stamp;
      }
    }
  }
  return next;
}

/** V7 auto_baseline_landmarks: hits never seen before that are
 *  already >45 days past get acked silently; everything else is
 *  marked seen. Returns null when nothing changed. */
export function autoBaseline(
  hits: LandmarkHit[],
  seen: Record<string, string>,
  acks: Record<string, string>,
  today = new Date(),
): { seen: Record<string, string>; acks: Record<string, string> } | null {
  let changed = false;
  const nextSeen = { ...seen };
  const nextAcks = { ...acks };
  const stamp = today.toISOString().slice(0, 10);
  for (const h of hits) {
    if (nextSeen[h.key]) continue;
    if (h.daysPast > ANNIV_BASELINE_GRACE) nextAcks[h.key] = stamp;
    else nextSeen[h.key] = stamp;
    changed = true;
  }
  return changed ? { seen: nextSeen, acks: nextAcks } : null;
}
