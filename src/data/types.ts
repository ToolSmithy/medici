/** Canonical V8 data shapes. Designed fresh (no V7 migration — only
 *  two V7 installs exist) but honouring the V7 invariants:
 *  - Patreon-sourced fields vs APP-RECORDED fields are distinct;
 *    imports/syncs refresh the former and must NEVER touch the latter.
 *  - Patrons key by Patreon user id ("id:<userId>").
 *  - Deliveries are RECORDS (who, which reward, which period, when) —
 *    the ledger is DERIVED from them, never stored. */

export interface Patron {
  id: string;
  // ---- Patreon-sourced (refreshed by every import/sync) ----
  name: string;
  email: string;
  tier: string;
  status: string;          // "Active patron" | "Former patron" | …
  pays: "Monthly" | "Annual";
  pledge: number;
  lifetime: number;
  since: string;           // ISO date
  discord: string;         // handle (CSV imports carry it)
  discordId: string;       // Discord user id (API syncs carry it)
  inLastImport: boolean;
  // ---- app-recorded (imports must never touch) ----
  noteIcon: string;
  noteShort: string;
  noteLong: string;
  scrollName: string;
  hideFromScroll: boolean;
  monthsAdjust: number;
}

export interface Reward {
  id: string;
  name: string;
  freq: "Every month" | "Every year paid for" | "One time";
  tiers: string[];
  /** unticked = kept but ignored by the ledger (V7 'Active'). Absent
   *  means active. */
  active?: boolean;
}

/** One recorded delivery — the source of truth the fulfilment ledger
 *  is computed from (ported V7 model). */
export interface Delivery {
  patronId: string;
  rewardId: string;
  period: string;          // "2026-10" | "year-3" | ""
  date: string;            // ISO date recorded
}

export interface Settings {
  dark: boolean;
  dateFormat: "dmy" | "mdy";
  welcomed: boolean;
  /** YouTube channel URL / @handle / id for the free uploads feed */
  youtubeRef: string;
  /** ask before "Deliver ALL" */
  confirmAll: boolean;
  /** page shown on launch */
  startTab: string;
  /** hours before Patreon data counts as stale (auto-resync on launch) */
  freshHours: number;
  /** hours before the Discord member list counts as stale */
  discordFreshHours: number;
  /** chart markers on Activity/Revenue */
  markerPosts: boolean;
  markerVideos: boolean;
}

import type { ScrollStyle } from "../scroll/layout";
import { blankAccounting, type Accounting } from "../logic/accounting";

export interface ScrollDef {
  name: string;
  groups: string[];          // tier groups; [] = all
  sort: string;
  activeOnly: boolean;
  style: ScrollStyle;
}

export interface PickedEntry {
  patronId: string;
  name: string;              // kept verbatim: history survives renames
  tier: string;
  date: string;              // ISO
  note: string;
}

export interface PickerDef {
  id: string;
  name: string;
  groups: string[];
  activeOnly: boolean;
  weights: Record<string, number>;
  winLimit: number;
  resetValue: number;
  resetMode: "days" | "picks";
  showReturned: boolean;
  picked: PickedEntry[];
}

export interface EventDef {
  id: string;
  name: string;
  date: string;              // ISO
  start: string;             // HH:MM
  end: string;               // "" = none
  zone: string;              // IANA, "" = this computer
  link: string;
  tiers: string[];
}

export interface LandmarkRule {
  id: string;
  trigger: "anniversary" | "lifetime" | "months";
  value: number;
  action: string;
  active: boolean;
  /** display name, e.g. "1-year print" (falls back to the action) */
  name?: string;
  /** show anniversaries this many days EARLY (V7 'Warn days') */
  warnDays?: number;
  /** tier groups it applies to; empty/absent = all */
  tiers?: string[];
}

export interface AppData {
  schema: 6;
  demo: boolean;
  patrons: Patron[];
  rewards: Reward[];
  deliveries: Delivery[];
  /** working status per patronId::rewardId (cleared by delivering) */
  workStatus: Record<string, string>;
  scrolls: ScrollDef[];
  pickers: PickerDef[];
  events: EventDef[];
  landmarkRules: LandmarkRule[];
  /** acked landmark keys (patronId::lid) -> ISO date */
  landmarkAcks: Record<string, string>;
  /** landmark keys that have been SHOWN at least once (auto-baseline) */
  landmarkSeen?: Record<string, string>;
  /** tier groups whose patrons get Discord server access */
  discordTiers: string[];
  /** exempt Discord user ids (mods, staff — stay without a pledge) */
  discordAllowed: string[];
  /** goal, income/expense items, imported payout months */
  accounting: Accounting;
  /** user 'Combine' rules: fold group A into group B (V7 tier_merge) */
  tierMerge?: Record<string, string>;
  /** tier groups hidden from tools and tier lists (V7 tier_excluded) */
  tierExcluded?: string[];
  lastImport: string;
}

export const DEFAULT_SETTINGS: Settings = {
  dark: false,
  dateFormat: "dmy",
  welcomed: false,
  youtubeRef: "",
  confirmAll: true,
  startTab: "Patrons",
  freshHours: 24,
  discordFreshHours: 24,
  markerPosts: true,
  markerVideos: true,
};

/* ---- schema migration ---- */

interface V1LedgerRow {
  key: string; patronId: string; rewardId: string;
  due: number; delivered: number; status: string;
}
interface V1AppData {
  schema: 1; demo: boolean; patrons: Patron[]; rewards: Reward[];
  ledger: V1LedgerRow[]; lastImport: string;
}
type V2AppData = Omit<AppData, "schema" | "scrolls" | "pickers"
  | "events" | "landmarkRules" | "landmarkAcks" | "discordTiers"
  | "discordAllowed"> & { schema: 2 };
type V3AppData = Omit<AppData, "schema" | "discordTiers"
  | "discordAllowed" | "accounting"> & { schema: 3 };
type V4AppData = Omit<AppData, "schema" | "discordTiers"
  | "discordAllowed" | "accounting"> & { schema: 4 };
type V5AppData = Omit<AppData, "schema" | "accounting"> & { schema: 5 };

import { tierGroup } from "../logic/core";

/** 3 → 4: tiers stored FOLDED (tierGroup) everywhere — data synced
 *  before the folding change still has raw Patreon titles like
 *  'Gold (Archived)'. Picked-history entries stay verbatim. */
function foldTiers(d: V3AppData): V4AppData {
  const fold = (t: string) => tierGroup(t);
  return {
    ...d,
    schema: 4,
    patrons: d.patrons.map((p) => ({ ...p, tier: fold(p.tier) })),
    rewards: d.rewards.map((r) => ({ ...r, tiers: r.tiers.map(fold) })),
    scrolls: d.scrolls.map((s) => ({ ...s, groups: s.groups.map(fold) })),
    events: d.events.map((e) => ({ ...e, tiers: e.tiers.map(fold) })),
    pickers: d.pickers.map((pk) => ({
      ...pk,
      groups: pk.groups.map(fold),
      weights: Object.fromEntries(Object.entries(pk.weights).map(
        ([g, w]) => [fold(g), w])),
    })),
  };
}

/** 4 → 5: discord split into handle + user id (API syncs stored the
 *  NUMERIC id in the handle field — a snowflake is 15+ digits, which
 *  no Discord username can be), plus the Discord tab's tier/allow
 *  lists. */
function splitDiscord(d: V4AppData): V5AppData {
  return {
    ...d,
    schema: 5,
    patrons: d.patrons.map((p) => {
      const raw = (p as Patron).discord ?? "";
      const isId = /^\d{15,}$/.test(raw);
      return {
        ...p,
        discord: isId ? "" : raw,
        discordId: (p as Patron).discordId ?? (isId ? raw : ""),
      };
    }),
    discordTiers: [],
    discordAllowed: [],
  };
}

/** 5 → 6: the Accounting tab's goal/items/payouts join the data. */
const addAccounting = (d: V5AppData): AppData =>
  ({ ...d, schema: 6, accounting: blankAccounting() });

/** Fresh collections for data that predates them. */
export function defaultCollections(): Pick<AppData,
  "scrolls" | "pickers" | "events" | "landmarkRules" | "landmarkAcks"> {
  return {
    scrolls: [],
    pickers: [{
      id: "p1", name: "Picker 1", groups: [], activeOnly: true,
      weights: {}, winLimit: 1, resetValue: 30, resetMode: "days",
      showReturned: true, picked: [],
    }],
    events: [],
    landmarkRules: [
      { id: "l1", trigger: "anniversary", value: 2,
        action: "Personal thank-you message", active: true },
      { id: "l2", trigger: "lifetime", value: 1000,
        action: "Signed print", active: true },
    ],
    landmarkAcks: {},
  };
}

export function migrateData(raw: unknown): AppData | null {
  const d = raw as { schema?: number } | null;
  if (!d || typeof d !== "object") return null;
  if (d.schema === 6) return d as AppData;
  if (d.schema === 5) return addAccounting(d as V5AppData);
  if (d.schema === 4) return addAccounting(splitDiscord(d as V4AppData));
  if (d.schema === 3) {
    return addAccounting(splitDiscord(foldTiers(d as V3AppData)));
  }
  if (d.schema === 2) {
    return addAccounting(splitDiscord(foldTiers({
      ...(d as V2AppData), schema: 3, ...defaultCollections(),
    })));
  }
  if (d.schema === 1) {
    const v1 = d as V1AppData;
    if (v1.demo) return null;        // demo data: fresh seed instead
    const today = new Date().toISOString().slice(0, 10);
    const period = `${today.slice(0, 7)}`;
    const deliveries: Delivery[] = [];
    const workStatus: Record<string, string> = {};
    const freqOf = new Map(v1.rewards.map((r) => [r.id, r.freq]));
    for (const l of v1.ledger ?? []) {
      if (l.status) workStatus[l.key] = l.status;
      const freq = freqOf.get(l.rewardId);
      const n = freq === "Every month"
        ? Math.min(1, l.delivered) : l.delivered;
      for (let i = 0; i < n; i++) {
        deliveries.push({
          patronId: l.patronId, rewardId: l.rewardId,
          period: freq === "Every year paid for" ? `year-${i + 1}`
            : freq === "Every month" ? period : "",
          date: today,
        });
      }
    }
    return addAccounting(splitDiscord(foldTiers({
      schema: 3, demo: false, patrons: v1.patrons,
      rewards: v1.rewards, deliveries, workStatus,
      ...defaultCollections(),
      lastImport: v1.lastImport ?? "",
    })));
  }
  return null;
}
