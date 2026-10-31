/** The V7 calculation logic, ported faithfully from ph_model.py and
 *  verified by the parity harness (tests/parity) against the Python
 *  originals on the real campaign CSV. Every hard-won rule from the
 *  V6.x bug hunts is embodied here:
 *  - months paid = lifetime ÷ own pledge; one ANNUAL charge = 12
 *    months instantly, but FLOORED — half an annual charge must not
 *    count as a paid year (+0.05 tolerates FX/price drift only).
 *  - monthly rewards are PER PERIOD (due 1 this month, delivered
 *    counted within this month); yearly = per full year PAID;
 *    include-former never applies to monthly rewards.
 *  - free members are never "active", whatever their status says. */
import type { Delivery, Patron, Reward } from "../data/types";

export const NO_TIER = "(no tier)";

/** Fold a Patreon tier name into its base group so archived and
 *  renamed variants count together: parentheticals and 'Archived'
 *  suffixes drop, shouting is calmed — 'Gold Tier (Old) - Archived'
 *  -> 'Gold Tier', 'SUPERFAN!' -> 'Superfan'. (V7 tier_group.) */
export function tierGroup(tier: string | null | undefined): string {
  let t = (tier ?? "").replace(/\(.*?\)/g, "");
  t = t.replace(/[-–]?\s*archived/gi, "");
  t = t.replace(/[^\w\s]/g, "").trim();
  t = t.replace(/\s+/g, " ");
  if (!t) return NO_TIER;
  if (t === t.toUpperCase() || t === t.toLowerCase()) {
    return t.replace(/\w\S*/g,
      (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  }
  return t;
}

/** Apply the user's 'Combine' rules so e.g. an archived tier the
 *  auto-folding can't recognise still counts as its successor.
 *  Cycle-safe. (V7 group_alias.) */
export function groupAlias(
  merges: Record<string, string> | undefined, g: string,
): string {
  if (!merges) return g;
  const seen = new Set<string>();
  while (merges[g] && !seen.has(g)) {
    seen.add(g);
    g = merges[g];
  }
  return g;
}

export const isFree = (p: Patron) => p.status === "Free member";

export function isActive(p: Patron): boolean {
  if (isFree(p)) return false;
  const s = p.status.toLowerCase();
  return (s.includes("active") || s === "") && p.inLastImport;
}

export const isAnnual = (p: Patron) => p.pays === "Annual";

export function monthsPaid(p: Patron): number {
  const pledge = p.pledge || 0;
  const lifetime = p.lifetime || 0;
  let base: number;
  if (pledge <= 0) {
    base = 0;
  } else if (isAnnual(p)) {
    base = Math.floor(lifetime / pledge + 0.05) * 12;
  } else {
    base = Math.floor(lifetime / pledge + 0.05);
  }
  return Math.max(0, base + Math.trunc(p.monthsAdjust || 0));
}

export function rewardApplies(
  reward: Reward, p: Patron, group?: string,
): boolean {
  return !reward.tiers.length || reward.tiers.includes(group ?? p.tier);
}

export const currentPeriod = (today = new Date()) =>
  `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}`;

export interface LedgerComputedRow {
  key: string;             // patronId::rewardId
  patronId: string;
  rewardId: string;
  due: number;
  delivered: number;
  dueLabel: string;
  nextPeriod: string;
  /** honoured best-ever tier, when the override promoted this row */
  honoured: string;
  honouredMonthly: number;
}

export function computeLedger(
  patrons: Patron[],
  rewards: Reward[],
  deliveries: Delivery[],
  opts: {
    includeFormer?: boolean;
    period?: string;
    /** "honour highest tier held": {patronId: {group, monthly}} —
     *  changes WHICH tier counts and the yearly accrual price, never
     *  how much paying counts (the 12-months rule always holds). */
    groupOverride?: Record<string, { group: string; monthly: number }>;
  } = {},
): LedgerComputedRow[] {
  const includeFormer = opts.includeFormer ?? false;
  const period = opts.period ?? currentPeriod();
  const overrides = opts.groupOverride ?? {};
  const counts = new Map<string, number>();
  const periodCounts = new Map<string, number>();
  for (const d of deliveries) {
    const k = `${d.patronId}::${d.rewardId}`;
    counts.set(k, (counts.get(k) ?? 0) + 1);
    const kp = `${k}::${d.period}`;
    periodCounts.set(kp, (periodCounts.get(kp) ?? 0) + 1);
  }
  const rows: LedgerComputedRow[] = [];
  for (const reward of rewards) {
    if (reward.active === false) continue;    // kept but ignored (V7)
    for (const p of patrons) {
      const ov = overrides[p.id];
      if (!rewardApplies(reward, p, ov?.group)) continue;
      const key = `${p.id}::${reward.id}`;
      const deliveredTotal = counts.get(key) ?? 0;
      let due: number;
      let delivered: number;
      let dueLabel: string;
      let nextPeriod: string;
      if (reward.freq === "Every year paid for") {
        if (!(isActive(p) || includeFormer)) continue;
        due = ov?.monthly
          ? Math.floor((p.lifetime || 0) / ov.monthly / 12)
          : Math.floor(monthsPaid(p) / 12);
        if (due === 0 && deliveredTotal === 0) continue;
        delivered = deliveredTotal;
        dueLabel = `${due} year${due === 1 ? "" : "s"}`;
        nextPeriod = `year-${delivered + 1}`;
      } else if (reward.freq === "Every month") {
        if (!isActive(p)) continue;
        due = 1;
        delivered = periodCounts.get(`${key}::${period}`) ?? 0;
        dueLabel = period;
        nextPeriod = period;
      } else {                       // One time
        if (!(isActive(p) || includeFormer)) continue;
        due = 1;
        delivered = deliveredTotal;
        dueLabel = "one-time";
        nextPeriod = "";
      }
      rows.push({
        key, patronId: p.id, rewardId: reward.id,
        due, delivered, dueLabel, nextPeriod,
        honoured: ov?.group ?? "",
        honouredMonthly: ov?.monthly ?? 0,
      });
    }
  }
  const nameOf = new Map(patrons.map((p) => [p.id, p.name.toLowerCase()]));
  const rewardName = new Map(rewards.map((r) => [r.id, r.name.toLowerCase()]));
  rows.sort((a, b) =>
    Number(a.delivered >= a.due) - Number(b.delivered >= b.due)
    || (rewardName.get(a.rewardId)! < rewardName.get(b.rewardId)! ? -1
      : rewardName.get(a.rewardId)! > rewardName.get(b.rewardId)! ? 1 : 0)
    || (nameOf.get(a.patronId)! < nameOf.get(b.patronId)! ? -1
      : nameOf.get(a.patronId)! > nameOf.get(b.patronId)! ? 1 : 0));
  return rows;
}

/** Median monthly-equivalent pledge per tier — "what does this tier
 *  cost", for ranking (median so one annual payer can't catapult a
 *  cheap tier to the top). */
export function tierPrices(patrons: Patron[]): Map<string, number> {
  const per = new Map<string, number[]>();
  for (const p of patrons) {
    const monthly = isFree(p) ? 0
      : (p.pledge || 0) / (isAnnual(p) ? 12 : 1);
    const list = per.get(p.tier) ?? [];
    list.push(monthly);
    per.set(p.tier, list);
  }
  const out = new Map<string, number>();
  for (const [g, v] of per) {
    out.set(g, v.sort((a, b) => a - b)[Math.floor(v.length / 2)]);
  }
  return out;
}
