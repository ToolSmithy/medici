/** THE PARITY HARNESS: the V7 Python logic is the oracle; the V8
 *  TypeScript port must produce IDENTICAL results on the real
 *  campaign CSV. Regenerate the oracle with scratchpad
 *  parity_dump.py whenever V7-side expectations change.
 *
 *  Fixtures live in tests/parity/ (gitignored — real campaign data,
 *  ids and numbers only). Tests skip politely when they're absent so
 *  CI and other machines still pass. */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { mergeImport, readPatreonCsv } from "../src/data/csv";
import { computeLedger, isActive, isAnnual, isFree, monthsPaid } from "../src/logic/core";
import { highestTierGroups } from "../src/logic/analytics";
import { discordRows, type DiscordMember } from "../src/api/discord";
import {
  effectiveGoal, monthList, monthlyRows, patreonForecast, yearSummary,
  type AcctItem,
} from "../src/logic/accounting";
import type { PledgeEvent } from "../src/api/patreon";
import type { Reward } from "../src/data/types";

const EXPECTED = join(__dirname, "parity", "v7-expected.json");
// local-only fixture: the real members CSV, located via env or the
// gitignored parity folder — no private path or campaign reference
// lives in source (TSMR §2)
const CSV_POINTER = join(__dirname, "parity", "csv-path.txt");
const CSV = process.env.MEDICI_PARITY_CSV
  ?? (existsSync(CSV_POINTER)
    ? readFileSync(CSV_POINTER, "utf-8").trim() : "");

const ready = existsSync(EXPECTED) && existsSync(CSV);

interface ExpectedPatron {
  pledge: number; lifetime: number; annual: boolean; free: boolean;
  status: string; active: boolean; months: number; tier: string;
}
interface Expected {
  count: number;
  period: string;
  patrons: Record<string, ExpectedPatron>;
  ledger_current: [string, string, number, number, string][];
  ledger_with_former: [string, string, number, number, string][];
  campaign_currency: string;
  events: PledgeEvent[];
  honour: Record<string, [string, number]>;
  discord: {
    tiers: string[];
    members: { id: string; username: string; global_name: string;
      nick: string; bot: boolean; joined_at: string }[];
    allowed: string[];
    ids: Record<string, string>;
    rows: string[][];
  };
  accounting: {
    today: string;
    items: AcctItem[];
    payouts: Record<string, number>;
    last_history_sync: string;
    months: string[];
    rows: [string, number, number, number, number, number, string,
      number | null][];
    year: number[];
    goal: [number, boolean];
    forecast: number[];
  };
}

const REWARDS: Reward[] = [
  { id: "r1", name: "Monthly thing", freq: "Every month", tiers: [] },
  { id: "r2", name: "Yearly thing", freq: "Every year paid for", tiers: [] },
  { id: "r3", name: "Once thing", freq: "One time", tiers: [] },
];

describe.skipIf(!ready)("V7 ↔ V8 parity on the real CSV", () => {
  const expected = ready
    ? (JSON.parse(readFileSync(EXPECTED, "utf-8")) as Expected)
    : (null as never);
  const patrons = ready
    ? mergeImport([], readPatreonCsv(readFileSync(CSV, "utf-8")))
    : [];

  it("imports the same patron set", () => {
    expect(patrons.length).toBe(expected.count);
    const missing = Object.keys(expected.patrons)
      .filter((id) => !patrons.some((p) => p.id === id));
    expect(missing).toEqual([]);
  });

  it("matches pledge / lifetime / cadence / free / tier per patron", () => {
    const diffs: string[] = [];
    for (const p of patrons) {
      const e = expected.patrons[p.id];
      if (!e) { diffs.push(`${p.id}: not in oracle`); continue; }
      if (Math.abs(p.pledge - e.pledge) > 0.005) {
        diffs.push(`${p.id} pledge ${p.pledge} != ${e.pledge}`);
      }
      if (Math.abs(p.lifetime - e.lifetime) > 0.005) {
        diffs.push(`${p.id} lifetime ${p.lifetime} != ${e.lifetime}`);
      }
      if (isAnnual(p) !== e.annual) {
        diffs.push(`${p.id} annual ${isAnnual(p)} != ${e.annual}`);
      }
      if (isFree(p) !== e.free) {
        diffs.push(`${p.id} free ${isFree(p)} != ${e.free} (status '${p.status}' vs '${e.status}')`);
      }
      if (p.tier !== e.tier) {
        diffs.push(`${p.id} tier '${p.tier}' != '${e.tier}'`);
      }
    }
    expect(diffs.slice(0, 12), `${diffs.length} field mismatches`).toEqual([]);
  });

  it("matches months_paid for every patron", () => {
    const diffs: string[] = [];
    for (const p of patrons) {
      const e = expected.patrons[p.id];
      if (e && monthsPaid(p) !== e.months) {
        diffs.push(`${p.id} months ${monthsPaid(p)} != ${e.months} ` +
          `(pledge ${p.pledge}, lifetime ${p.lifetime}, ${p.pays})`);
      }
    }
    expect(diffs.slice(0, 12), `${diffs.length} months mismatches`).toEqual([]);
  });

  it("matches is_active for every patron", () => {
    const diffs: string[] = [];
    for (const p of patrons) {
      const e = expected.patrons[p.id];
      if (e && isActive(p) !== e.active) {
        diffs.push(`${p.id} active ${isActive(p)} != ${e.active} (status '${p.status}')`);
      }
    }
    expect(diffs.slice(0, 12), `${diffs.length} active mismatches`).toEqual([]);
  });

  const compareLedger = (includeFormer: boolean,
    oracle: Expected["ledger_current"]) => {
    const rows = computeLedger(patrons, REWARDS, [], {
      includeFormer, period: expected.period,
    }).map((r) => [r.patronId, r.rewardId, r.due, r.delivered, r.dueLabel])
      .sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
    const want = [...oracle]
      .sort((a, b) => JSON.stringify(a) < JSON.stringify(b) ? -1 : 1);
    expect(rows.length, "row count").toBe(want.length);
    for (let i = 0; i < rows.length; i++) {
      if (JSON.stringify(rows[i]) !== JSON.stringify(want[i])) {
        expect(rows[i], `first diverging row at #${i}`).toEqual(want[i]);
      }
    }
  };

  it("matches the full ledger (current patrons)", () => {
    compareLedger(false, expected.ledger_current);
  });

  it("matches the full ledger (including former)", () => {
    compareLedger(true, expected.ledger_with_former);
  });

  it("matches honour-highest-tier on the real pledge history", () => {
    const got = highestTierGroups(patrons, expected.events,
      expected.campaign_currency);
    const diffs: string[] = [];
    const keys = new Set([
      ...Object.keys(got), ...Object.keys(expected.honour)]);
    for (const k of keys) {
      const g = got[k];
      const e = expected.honour[k];
      if (!g) { diffs.push(`${k}: missing (oracle: ${e[0]})`); continue; }
      if (!e) { diffs.push(`${k}: extra (${g.group})`); continue; }
      if (g.group !== e[0] || Math.abs(g.monthly - e[1]) > 1e-6) {
        diffs.push(`${k}: ${g.group}@${g.monthly} != ${e[0]}@${e[1]}`);
      }
    }
    expect(diffs.slice(0, 12),
      `${diffs.length} honour mismatches of ${keys.size}`).toEqual([]);
    expect(Object.keys(got).length).toBeGreaterThan(0);
  });

  it("matches the Discord cross-check rows", () => {
    const dc = expected.discord;
    const members: DiscordMember[] = dc.members.map((m) => ({
      id: m.id, username: m.username, globalName: m.global_name,
      nick: m.nick, bot: m.bot, joinedAt: m.joined_at,
    }));
    const withIds = patrons.map((p) =>
      dc.ids[p.id] ? { ...p, discordId: dc.ids[p.id] } : p);
    const rows = discordRows(withIds, dc.tiers, members, dc.allowed, true)
      .map((r) => [r.kind, r.key ?? "", r.memberId ?? "", r.color,
        r.name, r.tier, r.discord, r.email, r.status, r.note]);
    const norm = (l: string[][]) => [...l].map((r) => JSON.stringify(r)).sort();
    expect(rows.length, "row count").toBe(dc.rows.length);
    expect(norm(rows)).toEqual(norm(dc.rows));
    expect(rows.length).toBeGreaterThan(10);
  });

  it("matches the accounting engine on the real history", () => {
    const ac = expected.accounting;
    const today = new Date(ac.today + "T12:00");
    const acct = { goal: 0, items: ac.items, payouts: ac.payouts };
    const an = {
      events: expected.events,
      campaignCurrency: expected.campaign_currency,
      downloadedAt: ac.last_history_sync,
    };
    expect(monthList(12, today)).toEqual(ac.months);

    const rows = monthlyRows(acct, an, patrons, undefined, true, today);
    const diffs: string[] = [];
    const close = (a: number | null | undefined, b: number | null) => {
      if (a == null || b == null) return (a ?? null) === b;
      return Math.abs(a - b) < 0.01;
    };
    rows.forEach((r, i) => {
      const [month, pat, other, income, exp, net, src, estFull] = ac.rows[i];
      if (r.month !== month || !close(r.patreon, pat)
          || !close(r.other, other) || !close(r.income, income)
          || !close(r.expenses, exp) || !close(r.net, net)
          || r.source !== src || !close(r.estFull, estFull)) {
        diffs.push(`${r.month}: ${JSON.stringify(r)} != `
          + JSON.stringify(ac.rows[i]));
      }
    });
    expect(diffs, `${diffs.length} month mismatches`).toEqual([]);

    const year = yearSummary(acct, an, patrons, true, today);
    year.forEach((v, i) => expect(v, `year[${i}]`).toBeCloseTo(ac.year[i], 2));

    const [goal, auto] = effectiveGoal(acct, an, patrons, true, today);
    expect([goal, auto]).toEqual(ac.goal);

    const fc = patreonForecast(acct, an, patrons, 6, today);
    fc.forEach((v, i) =>
      expect(v, `forecast[${i}]`).toBeCloseTo(ac.forecast[i], 2));
  });
});
