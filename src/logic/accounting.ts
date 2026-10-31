/** Accounting engine, ported faithfully from V7 ph_accounting.py:
 *  monthly income/expense series, goal and break-even maths, year
 *  forecast, Patreon payout-CSV import. Laid out the way Xero/
 *  QuickBooks dashboards teach: money in vs money out per month, net
 *  line, goal to work towards. */
import type { PledgeEvent } from "../api/patreon";
import type { Patron } from "../data/types";
import { collectedIn, collectedMonthly, currentMrr } from "./analytics";

/* Patreon takes a flat platform fee plus payment processing/payout
 * costs; creators typically lose 11–15% of gross. Used to show a net
 * RANGE whenever no payout CSV gives the real figure. */
export const FEE_LO = 0.11;
export const FEE_HI = 0.15;

export interface AcctItem {
  id: string;
  label: string;
  kind: "income" | "expense";
  amount: number;
  /** monthly | yearly | range (amount per month within start..end) |
   *  once (date's month only) */
  freq: "monthly" | "yearly" | "range" | "once";
  date?: string;             // once: "YYYY-MM-DD" (month part used)
  start?: string;            // range
  end?: string;              // range ("" = open)
}

export interface Accounting {
  goal: number;
  items: AcctItem[];
  /** imported payout CSV: {"YYYY-MM": net dollars} */
  payouts: Record<string, number>;
}

export const blankAccounting = (): Accounting =>
  ({ goal: 0, items: [], payouts: {} });

/** What the analytics parts of the engine need. */
export interface AcctHistory {
  events: PledgeEvent[];
  campaignCurrency: string;
  downloadedAt: string;
  /** monthly YouTube revenue {"YYYY-MM": dollars} — arrives with the
   *  Google integration; empty until then */
  ytRevenue?: Record<string, number>;
}

const iso = (d: Date) => d.toISOString().slice(0, 10);
const ym = (y: number, m: number) =>
  `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}`;

/** The last nBack months as 'YYYY-MM', oldest first, ending now. */
export function monthList(nBack = 12, today = new Date()): string[] {
  const out: string[] = [];
  for (let i = nBack - 1; i >= 0; i--) {
    let y = today.getFullYear();
    let m = today.getMonth() + 1 - i;
    while (m <= 0) { y -= 1; m += 12; }
    out.push(ym(y, m));
  }
  return out;
}

/** 'YYYY-MM' from `back` months ago to `forward` ahead — the current
 *  month sits in the middle, so the chart can put the today line at
 *  centre stage and forecast to the right of it. */
export function monthSpan(back = 6, forward = 6, today = new Date()): string[] {
  const out: string[] = [];
  for (let off = -back; off <= forward; off++) {
    let y = today.getFullYear();
    let m = today.getMonth() + 1 + off;
    while (m <= 0) { y -= 1; m += 12; }
    while (m > 12) { y += 1; m -= 12; }
    out.push(ym(y, m));
  }
  return out;
}

/** What an income/expense item contributes in a given month. */
export function itemMonthly(item: AcctItem, month: string): number {
  const amount = item.amount || 0;
  if (item.freq === "monthly") return amount;
  if (item.freq === "yearly") return amount / 12;
  if (item.freq === "range") {
    const s = (item.start || item.date || "").slice(0, 7);
    const e = (item.end || "9999-12").slice(0, 7);
    return s && s <= month && month <= e ? amount : 0;
  }
  return (item.date || "").slice(0, 7) === month ? amount : 0;
}

const hasHistory = (an: AcctHistory | null): an is AcctHistory =>
  !!an && an.events.length > 0;

/** [amount, source]: the imported payout when one exists (real, net
 *  of fees), else the gross estimate from pledge history. */
export function patreonMonth(
  acct: Accounting, an: AcctHistory | null, patrons: Patron[],
  month: string, today = new Date(),
): [number, "payout" | "estimate"] {
  if (month in acct.payouts) return [acct.payouts[month], "payout"];
  if (an) {
    if (hasHistory(an)) {
      for (const [miso, val] of
        collectedMonthly(an.events, an.campaignCurrency)) {
        if (miso.slice(0, 7) === month) return [val, "estimate"];
      }
      return [0, "estimate"];
    }
    if (month === iso(today).slice(0, 7)) {
      return [currentMrr(patrons), "estimate"];
    }
  }
  return [0, "estimate"];
}

/** {gross, net} — gross from the charge history (or MRR for the
 *  current month without history), net from an imported payout CSV.
 *  null = genuinely unknown. */
export function patreonMonthDetail(
  acct: Accounting, an: AcctHistory | null, patrons: Patron[],
  month: string, today = new Date(),
): { gross: number | null; net: number | null } {
  const net = month in acct.payouts ? acct.payouts[month] : null;
  let gross: number | null = null;
  if (hasHistory(an)) {
    gross = 0;
    for (const [miso, val] of
      collectedMonthly(an.events, an.campaignCurrency)) {
      if (miso.slice(0, 7) === month) { gross = val; break; }
    }
  } else if (month === iso(today).slice(0, 7)) {
    gross = currentMrr(patrons);
  }
  return { gross, net };
}

/** Full-month gross estimate for the CURRENT month:
 *
 *      what's already in  +  the typical rest-of-month
 *
 *  where 'typical rest' is the MEDIAN of what the last 3 full months
 *  still collected after this same day-of-month. ADDITIVE on purpose:
 *  a ratio approach multiplies an early-month blip by 4–5× on
 *  back-loaded campaigns; here a hot start only adds the money
 *  actually banked. Cutoff day = the last history download's
 *  day-of-month (or today if sooner). */
export function currentMonthEstimate(
  an: AcctHistory | null, grossSoFar: number, today = new Date(),
): number {
  if (!hasHistory(an)) return grossSoFar;
  const cur = iso(today).slice(0, 7);
  const sync = (an.downloadedAt || "").slice(0, 10);
  let cutoffDay = today.getDate();
  if (sync && sync.slice(0, 7) === cur) {
    const d = Number(sync.slice(8, 10));
    if (!Number.isNaN(d)) cutoffDay = Math.min(cutoffDay, d);
  } else if (sync && sync.slice(0, 7) < cur) {
    cutoffDay = 0;            // history predates this month entirely
  }
  const rests: number[] = [];
  // last day of the previous month, walked backwards
  let mend = new Date(today.getFullYear(), today.getMonth(), 0, 12);
  for (let k = 0; k < 3; k++) {
    const m = iso(mend).slice(0, 7);
    const total = collectedIn(an.events, an.campaignCurrency,
      `${m}-01`, iso(mend));
    if (total > 0) {
      const byThen = cutoffDay >= 1
        ? collectedIn(an.events, an.campaignCurrency, `${m}-01`,
            `${m}-${String(Math.min(cutoffDay, mend.getDate())).padStart(2, "0")}`)
        : 0;
      rests.push(Math.max(total - byThen, 0));
    }
    mend = new Date(mend.getFullYear(), mend.getMonth(), 0, 12);
  }
  if (!rests.length) return grossSoFar;
  return grossSoFar + rests.sort((a, b) => a - b)[Math.floor(rests.length / 2)];
}

export interface MonthRow {
  month: string;
  patreon: number;
  youtube: number;
  other: number;
  income: number;
  expenses: number;
  net: number;
  source: "payout" | "estimate";
  gross: number | null;
  payout: number | null;
  /** current month only: additive full-month estimate */
  estFull?: number;
}

/** Per month: patreon, youtube, other income, expenses, net. */
export function monthlyRows(
  acct: Accounting, an: AcctHistory | null, patrons: Patron[],
  months?: string[], includeYt = true, today = new Date(),
): MonthRow[] {
  const ms = months ?? monthList(12, today);
  const yt = an?.ytRevenue ?? {};
  const cur = iso(today).slice(0, 7);
  const rows: MonthRow[] = [];
  for (const m of ms) {
    const [pat, src] = patreonMonth(acct, an, patrons, m, today);
    const detail = patreonMonthDetail(acct, an, patrons, m, today);
    const ytv = includeYt ? (yt[m] || 0) : 0;
    const other = acct.items.filter((i) => i.kind === "income")
      .reduce((a, i) => a + itemMonthly(i, m), 0);
    const exp = acct.items.filter((i) => i.kind === "expense")
      .reduce((a, i) => a + itemMonthly(i, m), 0);
    const income = pat + ytv + other;
    const row: MonthRow = {
      month: m, patreon: pat, youtube: ytv, other, income,
      expenses: exp, net: income - exp, source: src,
      gross: detail.gross, payout: detail.net,
    };
    if (m === cur && detail.gross !== null) {
      row.estFull = currentMonthEstimate(an, detail.gross, today);
    }
    rows.push(row);
  }
  return rows;
}

/** [ytdIncome, ytdExpenses, ytdNet, forecastFullYearNet]. Forecast =
 *  the year's actuals + the trailing-3-month average net for each
 *  remaining month. */
export function yearSummary(
  acct: Accounting, an: AcctHistory | null, patrons: Patron[],
  includeYt = true, today = new Date(),
): [number, number, number, number] {
  const y = today.getFullYear();
  const months = Array.from({ length: today.getMonth() + 1 },
    (_, i) => ym(y, i + 1));
  const rows = monthlyRows(acct, an, patrons, months, includeYt, today);
  const ytdIn = rows.reduce((a, r) => a + r.income, 0);
  const ytdEx = rows.reduce((a, r) => a + r.expenses, 0);
  const recent = rows.length >= 3 ? rows.slice(-3) : rows;
  const avgNet = recent.length
    ? recent.reduce((a, r) => a + r.net, 0) / recent.length : 0;
  const remaining = 12 - (today.getMonth() + 1);
  const ytdNet = ytdIn - ytdEx;
  return [ytdIn, ytdEx, ytdNet, ytdNet + avgNet * remaining];
}

/** [goal, isAuto]. The user's goal when set; otherwise a default
 *  worth aiming at: previous-3-full-months average income × 1.3,
 *  rounded UP to a clean number. 0 when there's no data either. */
export function effectiveGoal(
  acct: Accounting, an: AcctHistory | null, patrons: Patron[],
  includeYt = true, today = new Date(),
): [number, boolean] {
  const goal = acct.goal || 0;
  if (goal > 0) return [goal, false];
  const prev3 = monthList(4, today).slice(0, -1);   // last 3 FULL months
  const rows = monthlyRows(acct, an, patrons, prev3, includeYt, today);
  const avg = rows.reduce((a, r) => a + r.income, 0) / 3;
  if (avg <= 0) return [0, true];
  const target = avg * 1.3;
  const step = target < 10000 ? 500 : 1000;
  return [Math.ceil(target / step) * step, true];
}

/** Per-future-month Patreon income forecast (oldest first).
 *
 *  Level-plus-trend over the last 12 full months of collected Patreon
 *  money, tuned on real campaigns: annual-renewal spikes are damped by
 *  clipping each month to 1.5× the median; the level is the midpoint
 *  of the recent 3-month average and the 12-month average; the trend
 *  is the least-squares slope of the damped series, projected from
 *  the blend's centre of mass, DECAYING with distance. Never
 *  negative. */
export function patreonForecast(
  acct: Accounting, an: AcctHistory | null, patrons: Patron[],
  monthsAhead = 6, today = new Date(),
): number[] {
  const hist = monthList(13, today).slice(0, -1);   // full months only
  const vals = hist.map((m) =>
    patreonMonth(acct, an, patrons, m, today)[0]);
  while (vals.length && vals[0] === 0) vals.shift();
  if (vals.length < 3) {
    const base = currentMrr(patrons);
    return Array.from({ length: monthsAhead }, () => base);
  }
  const med = [...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)];
  const capped = med > 0 ? vals.map((v) => Math.min(v, 1.5 * med)) : vals;
  const n = capped.length;
  const lvlRecent = capped.slice(-3).reduce((a, v) => a + v, 0) / 3;
  const lvlYear = capped.reduce((a, v) => a + v, 0) / n;
  const base = (lvlRecent + lvlYear) / 2;
  const xm = (n - 1) / 2;
  let denom = 0;
  for (let i = 0; i < n; i++) denom += (i - xm) ** 2;
  denom = denom || 1;
  let slope = 0;
  for (let i = 0; i < n; i++) slope += (i - xm) * (capped[i] - lvlYear);
  slope /= denom;
  const centre = ((n - 2) + xm) / 2;        // blend's centre of mass
  // the trend DECAYS with distance (geometric partial sum): a linear
  // slope is honest 2–3 months out and reckless a year out
  const DECAY = 0.85;
  const damped = (dist: number) =>
    (1 - DECAY ** Math.max(dist, 0)) / (1 - DECAY);
  return Array.from({ length: monthsAhead }, (_, k) =>
    Math.max(0, base + slope * damped(n - 1 + (k + 1) - centre)));
}

/** {month: forecast} for FUTURE months only, honouring the two chart
 *  toggles (other income / subtract costs). */
export function forecastValues(
  acct: Accounting, an: AcctHistory | null, patrons: Patron[],
  months: string[], includeOther = false, includeExpenses = false,
  today = new Date(),
): Record<string, number> {
  const cur = iso(today).slice(0, 7);
  const future = months.filter((m) => m > cur);
  const pat = patreonForecast(acct, an, patrons, future.length, today);
  const out: Record<string, number> = {};
  future.forEach((m, k) => {
    let v = pat[k];
    if (includeOther) {
      v += acct.items.filter((i) => i.kind === "income")
        .reduce((a, i) => a + itemMonthly(i, m), 0);
    }
    if (includeExpenses) {
      v -= acct.items.filter((i) => i.kind === "expense")
        .reduce((a, i) => a + itemMonthly(i, m), 0);
    }
    out[m] = v;
  });
  return out;
}

/** Read a Patreon earnings/payout CSV -> {"YYYY-MM": net}. Tolerant
 *  of column-name variations: finds a date-ish column and the most
 *  net-ish amount column. */
export function parsePayoutCsv(text: string): Record<string, number> {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/)
    .filter((l) => l.trim());
  if (lines.length < 2) throw new Error("No rows found in that CSV.");
  // simple split is fine here: payout CSVs don't quote their numbers,
  // and we only read two columns found by name
  const split = (l: string) => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (const ch of l) {
      if (ch === '"') q = !q;
      else if (ch === "," && !q) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  const headers = split(lines[0]).map((h) => h.trim());
  const low = headers.map((h) => h.toLowerCase());
  const find = (...words: string[]) => {
    for (let i = 0; i < low.length; i++) {
      if (words.some((w) => low[i].includes(w))) return i;
    }
    return -1;
  };
  const dateCol = find("month", "date", "period");
  let netCol = find("net");
  if (netCol < 0) netCol = find("creator share", "creator_share");
  if (netCol < 0) netCol = find("payout", "earnings", "amount");
  if (dateCol < 0 || netCol < 0) {
    throw new Error("Couldn't find a date column plus a net/earnings "
      + `column in this CSV (saw: ${headers.slice(0, 10).join(", ")})`);
  }
  const out: Record<string, number> = {};
  for (const line of lines.slice(1)) {
    const cells = split(line);
    const raw = cells[dateCol] ?? "";
    let key = "";
    let m = /(\d{4})-(\d{2})/.exec(raw);
    if (m) key = `${m[1]}-${m[2]}`;
    else {
      m = /(\d{1,2})\/\d{1,2}\/(\d{4})/.exec(raw);
      if (!m) continue;
      key = `${m[2]}-${String(Number(m[1])).padStart(2, "0")}`;
    }
    const amt = /-?[\d,]+(?:\.\d+)?/.exec(cells[netCol] ?? "");
    if (amt) {
      out[key] = (out[key] ?? 0) + Number(amt[0].replace(/,/g, ""));
    }
  }
  if (!Object.keys(out).length) {
    throw new Error("No usable rows found in that CSV.");
  }
  for (const k of Object.keys(out)) {
    out[k] = Math.round(out[k] * 100) / 100;
  }
  return out;
}
