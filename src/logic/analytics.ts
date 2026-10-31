/** Analytics calculations over the pledge-event history (ported from
 *  V7 ph_analytics.py). The event store lives in its own file,
 *  outside the undo system, exactly like V7's analytics.json. */
import type { PledgeEvent } from "../api/patreon";
import type { Patron } from "../data/types";
import { isAnnual, isFree, tierGroup, tierPrices } from "./core";

export const APPROX_FX_USD: Record<string, number> = {
  USD: 1.0, EUR: 1.09, GBP: 1.28, CAD: 0.73, AUD: 0.66,
  NZD: 0.61, JPY: 0.0067, SEK: 0.095, NOK: 0.094,
  DKK: 0.146, CHF: 1.13, PLN: 0.25, CZK: 0.043,
  HUF: 0.0028, MXN: 0.054, BRL: 0.18, SGD: 0.74,
  HKD: 0.128, INR: 0.012,
};

/** Approximate conversion between currencies via USD. */
export function fx(amount: number, currency: string, campaignCurrency: string): number {
  if (!currency || currency === campaignCurrency) return amount;
  const toUsd = APPROX_FX_USD[currency.toUpperCase()];
  const fromUsd = APPROX_FX_USD[(campaignCurrency || "USD").toUpperCase()];
  if (!toUsd || !fromUsd) return amount;
  return (amount * toUsd) / fromUsd;
}

const round2 = (x: number) => Math.round(x * 100) / 100;

export const paidActive = (p: Patron) =>
  p.status === "Active patron" && !isFree(p) && (p.pledge || 0) > 0;

/** A patron's pledge as monthly-equivalent value. */
export const monthlyValue = (p: Patron) =>
  (p.pledge || 0) / (isAnnual(p) ? 12 : 1);

export const currentMrr = (patrons: Patron[]) =>
  patrons.filter(paidActive).reduce((a, p) => a + monthlyValue(p), 0);

const isPaidCharge = (ev: PledgeEvent) =>
  ev[2] === "subscription" && (ev[6] || "").toLowerCase() === "paid";

/** Actually-paid charges between two iso dates (approx converted). */
export function collectedIn(
  events: PledgeEvent[], campaignCurrency: string,
  start: string, end: string,
): number {
  let total = 0;
  for (const ev of events) {
    const d = ev[1].slice(0, 10);
    if (isPaidCharge(ev) && start <= d && d <= end) {
      total += fx(ev[3] || 0, ev[4], campaignCurrency);
    }
  }
  return total / 100;
}

/** [(iso first-of-month, dollars paid)] — continuous months. */
export function collectedMonthly(
  events: PledgeEvent[], campaignCurrency: string,
): [string, number][] {
  const per = new Map<string, number>();
  for (const ev of events) {
    if (isPaidCharge(ev)) {
      const m = ev[1].slice(0, 7);
      per.set(m, (per.get(m) ?? 0) + fx(ev[3] || 0, ev[4], campaignCurrency));
    }
  }
  if (!per.size) return [];
  const months = [...per.keys()].sort();
  const hi = months[months.length - 1];
  const out: [string, number][] = [];
  let y = Number(months[0].slice(0, 4));
  let mo = Number(months[0].slice(5, 7));
  for (;;) {
    const key = `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}`;
    if (key > hi) break;
    out.push([key + "-01", round2((per.get(key) ?? 0) / 100)]);
    mo += 1;
    if (mo === 13) { y += 1; mo = 1; }
  }
  return out;
}

export interface HonourEntry { group: string; monthly: number }

/** {patronId: {group, monthly}} — the best tier each patron EVER
 *  held, reconstructed from pledge history (every charge records its
 *  tier title). Only returned where history OUTRANKS the current
 *  tier, so honouring can only promote. "monthly" (the yearly-gift
 *  accrual basis) is the group's CURRENT price where the tier still
 *  exists; extinct groups fall back to the SMALLEST charge seen —
 *  overstating monthly UNDER-counts years, so gifts are never
 *  invented. (V7 highest_tier_groups, incl. the V6.6 lessons.) */
export function highestTierGroups(
  patrons: Patron[],
  events: PledgeEvent[],
  campaignCurrency: string,
): Record<string, HonourEntry> {
  const per = new Map<string, Map<string, number>>(); // uid -> group -> min cents
  for (const ev of events) {
    const title = (ev[5] || "").trim();
    if (!title || title.toLowerCase() === "free") continue;
    const cents = fx(ev[3] || 0, ev[4], campaignCurrency);
    if (cents <= 0) continue;
    const g = tierGroup(title);
    const d = per.get(ev[0]) ?? new Map<string, number>();
    d.set(g, Math.min(d.get(g) ?? Infinity, cents));
    per.set(ev[0], d);
  }
  const prices = tierPrices(patrons);           // dollars per month
  const byId = new Map(patrons.map((p) => [p.id, p]));
  const out: Record<string, HonourEntry> = {};
  for (const [uid, groupsMap] of per) {
    const key = `id:${uid}`;
    const p = byId.get(key);
    if (!p) continue;
    const rank = (g: string) => {
      const pr = prices.get(g);
      return pr && pr > 0 ? pr : (groupsMap.get(g) ?? 0) / 100;
    };
    let bestG = "";
    for (const g of groupsMap.keys()) {
      if (!bestG || rank(g) > rank(bestG)) bestG = g;
    }
    const curG = p.tier;
    if (bestG === curG || rank(bestG) <= (prices.get(curG) ?? 0)) continue;
    const pr = prices.get(bestG);
    out[key] = {
      group: bestG,
      monthly: pr && pr > 0 ? pr : (groupsMap.get(bestG) ?? 0) / 100,
    };
  }
  return out;
}

/** Walk pledge events chronologically: one (isoDate, activePaid, mrr)
 *  per day — the Activity/Revenue series backbone. */
export function dailySeries(
  patrons: Patron[],
  events: PledgeEvent[],
  campaignCurrency: string,
): [string, number, number][] {
  if (!events.length) return [];
  const sorted = [...events].sort((a, b) => (a[1] < b[1] ? -1 : 1));
  const annualOf = new Map(patrons.map((p) => [p.id, isAnnual(p)]));
  const monthlyCents = (ev: PledgeEvent) => {
    const cents = fx(ev[3] || 0, ev[4], campaignCurrency);
    return annualOf.get(`id:${ev[0]}`) ? cents / 12 : cents;
  };
  const pledges = new Map<string, number>();
  const apply = (ev: PledgeEvent) => {
    const [uid, , typ] = ev;
    if (typ === "pledge_delete") pledges.delete(uid);
    else if (["pledge_start", "pledge_upgrade", "pledge_downgrade"].includes(typ)) {
      if (ev[3]) pledges.set(uid, monthlyCents(ev));
      else if (!pledges.has(uid)) pledges.set(uid, 0);
    }
  };
  const out: [string, number, number][] = [];
  let ei = 0;
  const start = sorted[0][1].slice(0, 10);
  const d = new Date(start + "T12:00");
  const today = new Date();
  while (d <= today) {
    const iso = d.toISOString().slice(0, 10);
    while (ei < sorted.length && sorted[ei][1].slice(0, 10) <= iso) {
      apply(sorted[ei]);
      ei++;
    }
    let sum = 0;
    for (const v of pledges.values()) sum += v;
    out.push([iso, pledges.size, Math.round(sum) / 100]);
    d.setDate(d.getDate() + 1);
  }
  return out;
}
