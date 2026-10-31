/** The real store: persisted AppData + Settings, checkpoint/undo,
 *  CSV import with the drop guardrail. The fulfilment ledger is NOT
 *  stored — pages derive it from delivery records via logic/core
 *  (the ported, parity-tested V7 model). */
import {
  createContext, useCallback, useContext, useEffect, useMemo,
  useRef, useState,
} from "react";
import {
  discoverCampaign, fetchCampaignMeta, fetchMembers, fetchPledgeEvents,
  fetchPosts, patreonDefaults, type PatreonConfig, type PledgeEvent,
} from "../api/patreon";
import {
  blankDiscordState, discordDefaults, fetchGuildMembers,
  kickGuildMember, type DiscordCfg, type DiscordState,
} from "../api/discord";
import type { Accounting } from "../logic/accounting";
import {
  fetchMonthlyRevenue, fetchUploads, googleDefaults, oauthAuthorize,
  fetchMyChannel, type GoogleCfg,
} from "../api/google";
import { fetchYoutubeUploads, type SocialPost } from "../api/social";
import {
  highestTierGroups, type HonourEntry,
} from "../logic/analytics";
import { computeLedger, currentPeriod, tierPrices } from "../logic/core";
import { makeLedger, PATRONS, REWARDS } from "../mock/data";
import { DEFAULT_STYLE } from "../scroll/layout";
import { mergeImport, readPatreonCsv, type CsvPatron } from "./csv";
import {
  loadJson, loadRegistry, saveDailyBackup, saveJson, saveRegistry,
  setAccountPrefix, storageKind, type AccountEntry,
  type AccountRegistry,
} from "./storage";
import {
  adoptIdentity, authenticate, identityConfigured, identityState,
  initIdentity, resetIdentity, signOutIdentity,
} from "../api/identity";
import {
  cancelScheduledSync, runConnSync, scheduleConnSync,
  type SyncResult,
} from "./cloudsync";
import { groupAlias } from "../logic/core";
import {
  DEFAULT_SETTINGS, defaultCollections, migrateData, type AppData,
  type Delivery, type EventDef, type LandmarkRule, type Patron,
  type PickerDef, type Reward, type ScrollDef, type Settings,
} from "./types";

const MAX_UNDO = 50;

/** First-boot seed: the Phase-1 invented data, marked demo so a real
 *  CSV import can cleanly replace it. */
function seedData(): AppData {
  const patrons: Patron[] = PATRONS.map((p) => ({
    id: p.id, name: p.name, email: p.email, tier: p.tier,
    status: p.status, pays: p.pays, pledge: p.pledge,
    lifetime: p.lifetime, since: p.since, discord: p.discord,
    discordId: "",
    inLastImport: true,
    noteIcon: p.noteIcon, noteShort: p.noteShort, noteLong: "",
    scrollName: "", hideFromScroll: !p.inScroll, monthsAdjust: 0,
  }));
  const rewards: Reward[] = REWARDS.map((r) => ({ ...r, tiers: [...r.tiers] }));
  // synthesize believable delivery records from the old mock ledger
  const today = new Date().toISOString().slice(0, 10);
  const period = currentPeriod();
  const deliveries: Delivery[] = [];
  const workStatus: Record<string, string> = {};
  const freqOf = new Map(rewards.map((r) => [r.id, r.freq]));
  makeLedger(PATRONS).forEach((l, i) => {
    if (l.status) workStatus[`${l.patronId}::${l.rewardId}`] = l.status;
    const freq = freqOf.get(l.rewardId);
    const over = i % 11 === 3 ? 2 : 0;       // a few over-deliveries
    const n = (freq === "Every month" ? Math.min(1, l.delivered)
      : l.delivered) + (freq === "Every year paid for" ? over : 0);
    for (let k = 0; k < n; k++) {
      deliveries.push({
        patronId: l.patronId, rewardId: l.rewardId,
        period: freq === "Every year paid for" ? `year-${k + 1}`
          : freq === "Every month" ? period : "",
        date: today,
      });
    }
  });
  return {
    schema: 6, demo: true, patrons, rewards, deliveries, workStatus,
    discordTiers: ["Gold", "Legend"],
    discordAllowed: [],
    accounting: {
      goal: 5000,
      items: [
        { id: "ai1", label: "YouTube ads (est.)", kind: "income",
          amount: 1100, freq: "monthly" },
        { id: "ae1", label: "Studio rent", kind: "expense",
          amount: 2600, freq: "monthly" },
        { id: "ae2", label: "Software subscriptions", kind: "expense",
          amount: 180, freq: "monthly" },
      ],
      payouts: {},
    },
    scrolls: [
      { name: "Video credits", groups: ["Gold", "Legend"],
        sort: "By tier (grouped to top)", activeOnly: true,
        style: { ...DEFAULT_STYLE } },
      { name: "Supporter wall",
        groups: ["Bronze", "Silver", "Gold", "Legend"],
        sort: "Name A–Z", activeOnly: true,
        style: { ...DEFAULT_STYLE, mode: "Text block", size: 32 } },
    ],
    pickers: [{
      id: "p1", name: "Monthly art slot",
      groups: ["Gold", "Legend"], activeOnly: true,
      weights: { Gold: 3, Legend: 10 }, winLimit: 1,
      resetValue: 30, resetMode: "days", showReturned: true,
      picked: [
        { patronId: "", name: "Mara Kovacs", tier: "Legend",
          date: "2026-10-03", note: "October slot — space pirate portrait" },
        { patronId: "", name: "Felix Fontaine", tier: "Gold",
          date: "2026-09-05", note: "September slot" },
      ],
    }],
    events: [
      { id: "e1", name: "Live drawing stream", date: "2026-10-23",
        start: "19:00", end: "21:30", zone: "",
        link: "https://example.com/live", tiers: [] },
      { id: "e2", name: "Patron movie night", date: "2026-11-06",
        start: "20:00", end: "", zone: "America/Los_Angeles",
        link: "", tiers: ["Gold", "Legend"] },
    ],
    landmarkRules: [
      { id: "l1", trigger: "anniversary", value: 2,
        action: "Personal thank-you message", active: true },
      { id: "l2", trigger: "lifetime", value: 500,
        action: "Signed print", active: true },
      { id: "l3", trigger: "lifetime", value: 1000,
        action: "Original artwork", active: true },
    ],
    landmarkAcks: {},
    lastImport: "",
  };
}

/** Collections pages may rewrite wholesale through `mutate`. */
export interface MutableCollections {
  scrolls: ScrollDef[];
  pickers: PickerDef[];
  events: EventDef[];
  landmarkRules: LandmarkRule[];
  landmarkAcks: Record<string, string>;
  discordTiers: string[];
  discordAllowed: string[];
  accounting: Accounting;
  tierMerge: Record<string, string>;
  tierExcluded: string[];
}

/** The analytics store — pledge-event history + posts, kept in its
 *  own file OUTSIDE the undo system (V7's analytics.json model). */
export interface AnalyticsData {
  campaignCurrency: string;
  patronCount: number;
  events: PledgeEvent[];
  posts: [string, string, boolean, string][];
  downloadedAt: string;
  /** user chart notes [isoDate, label] (V7 analytics notes) */
  notes?: [string, string][];
  /** YouTube uploads [date, title, videoId] — RSS fetches accumulate,
   *  a Google sync brings the whole archive */
  socialPosts: SocialPost[];
  /** YouTube estimated revenue {"YYYY-MM": USD} from the Google link */
  ytRevenue: Record<string, number>;
}

const blankAnalytics = (): AnalyticsData => ({
  campaignCurrency: "USD", patronCount: 0, events: [], posts: [],
  downloadedAt: "", socialPosts: [], ytRevenue: {},
});

export interface ImportSummary {
  added: number; updated: number; missing: number; total: number;
}
export class ImportNeedsConfirm extends Error {
  summary: ImportSummary;
  constructor(summary: ImportSummary) {
    super("confirm");
    this.summary = summary;
  }
}

interface Store {
  loading: boolean;
  demo: boolean;
  lastImport: string;
  storageKind: string;
  patrons: Patron[];
  rewards: Reward[];
  deliveries: Delivery[];
  workStatus: Record<string, string>;
  scrolls: ScrollDef[];
  pickers: PickerDef[];
  events: EventDef[];
  landmarkRules: LandmarkRule[];
  landmarkAcks: Record<string, string>;
  landmarkSeen?: Record<string, string>;
  accounting: Accounting;
  tierMerge: Record<string, string>;
  tierExcluded: string[];
  /** tier groups present BEFORE combine/exclude (what the tools edit) */
  baseTiers: string[];
  tiers: string[];
  /** checkpointed wholesale update of a user collection */
  mutate: (desc: string, changes: Partial<MutableCollections>,
    coalesce?: boolean) => void;
  lastAction: string;
  canUndo: boolean;
  canRedo: boolean;
  settings: Settings;
  setSettings: (c: Partial<Settings>) => void;
  undo: () => void;
  redo: () => void;
  act: (desc: string) => void;
  setNote: (id: string, icon: string, short: string, long?: string) => void;
  setStatus: (key: string, status: string) => void;
  deliver: (key: string, period: string) => void;
  undoDeliver: (key: string) => void;
  trimDeliveries: (items: { key: string; excess: number }[]) => void;
  addReward: (r: Omit<Reward, "id">) => void;
  updateReward: (r: Reward) => void;
  deleteReward: (id: string) => void;
  importCsv: (text: string, force?: boolean) => ImportSummary;
  resetData: () => void;
  /* ---- Patreon connection ---- */
  patreon: PatreonConfig;
  /** members fetched so far during a running sync, else null */
  syncing: number | null;
  linkPatreon: (fields: Partial<PatreonConfig>) => Promise<string>;
  unlinkPatreon: () => void;
  syncPatreon: (force?: boolean) => Promise<ImportSummary>;
  /* ---- analytics / history ---- */
  analytics: AnalyticsData;
  /** pin a note to the charts (stored with the history, outside undo) */
  addChartNote: (date: string, label: string) => void;
  /** {done, total} while the history download runs, else null */
  historySyncing: { done: number; total: number } | null;
  downloadHistory: () => Promise<number>;
  /** best-ever tier per patron, from history ("" keys = none) */
  honourGroups: Record<string, HonourEntry>;
  /* ---- undo history & landmarks ---- */
  /** undo-stack descriptions, newest first */
  undoHistory: () => string[];
  /** rewind n steps (the history popup's "undo to here") */
  undoSteps: (n: number) => void;
  /** silent (no-checkpoint) landmark baseline write (V7 behaviour) */
  baselineLandmarks: (seen: Record<string, string>,
    acks: Record<string, string>) => void;
  /* ---- accounts & Google identity (TSMR §5c) ---- */
  accounts: AccountEntry[];
  activeAccount: string;
  addAccount: (name: string) => Promise<void>;
  switchAccount: (id: string) => Promise<void>;
  /** the ACTIVE account's Google identity email, or null */
  identityEmail: string | null;
  /** false in the browser preview / until the client file exists */
  identityReady: boolean;
  connSyncStatus: "off" | "idle" | "syncing" | "error";
  connSyncError: string | null;
  /** Sign in with Google — routes the identity to the right account
   *  (links here, switches to its repository, or creates one) and
   *  pulls the cloud connections so the Patreon link comes along.
   *  Returns the email, or null on failure. */
  signInAccount: () => Promise<string | null>;
  /** local sign-out only — the cloud copy stays */
  signOutAccount: () => Promise<void>;
  /** manual connections sync (the chip's Sync now) */
  syncConnections: () => Promise<void>;
  /* ---- Google / YouTube ---- */
  google: GoogleCfg;
  /** what's running ("Linking…", "Syncing uploads…"), else null */
  googleBusy: string | null;
  /** OAuth consent in the system browser; returns the channel title */
  linkGoogle: (fields: { clientId: string; clientSecret: string }) =>
    Promise<string>;
  unlinkGoogle: () => void;
  /** full upload history + monthly revenue into the analytics file */
  syncGoogle: () => Promise<{ videos: number; months: number }>;
  /** free RSS uploads fetch (no account needed); returns new count */
  fetchSocial: (ref: string) => Promise<number>;
  /* ---- Discord ---- */
  discordCfg: DiscordCfg;
  discordState: DiscordState;
  discordTiers: string[];
  discordAllowed: string[];
  /** members fetched so far during a running check, else null */
  discordChecking: number | null;
  /** save token+guild and verify by fetching members; returns count */
  linkDiscord: (fields: { botToken: string; guildId: string }) => Promise<number>;
  unlinkDiscord: () => void;
  /** re-fetch the member list; returns member count */
  checkDiscord: () => Promise<number>;
  /** kick one member from the server and drop them from the cache */
  kickDiscord: (memberId: string) => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

const pairOf = (key: string) => {
  const [patronId, rewardId] = key.split("::");
  return { patronId, rewardId };
};

/** Indices of the NEWEST n delivery records for a patron::reward pair
 *  (by date, then position) — what undo/cleanup remove. */
function newestIndices(deliveries: Delivery[], key: string, n: number): number[] {
  const { patronId, rewardId } = pairOf(key);
  const idx = deliveries
    .map((d, i) => ({ d, i }))
    .filter((x) => x.d.patronId === patronId && x.d.rewardId === rewardId)
    .sort((a, b) => (a.d.date < b.d.date ? -1 : a.d.date > b.d.date ? 1 : a.i - b.i))
    .map((x) => x.i);
  return idx.slice(-n);
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<AppData>(seedData);
  const [settings, setSettingsState] = useState<Settings>(DEFAULT_SETTINGS);
  const [patreon, setPatreonState] = useState<PatreonConfig>(patreonDefaults);
  const [syncing, setSyncing] = useState<number | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsData>(blankAnalytics);
  const [historySyncing, setHistorySyncing] =
    useState<{ done: number; total: number } | null>(null);
  const [discordCfg, setDiscordCfg] = useState<DiscordCfg>(discordDefaults);
  const [discordState, setDiscordState] =
    useState<DiscordState>(blankDiscordState);
  const [discordChecking, setDiscordChecking] = useState<number | null>(null);
  const [google, setGoogle] = useState<GoogleCfg>(googleDefaults);
  const [googleBusy, setGoogleBusy] = useState<string | null>(null);
  const [registry, setRegistry] =
    useState<AccountRegistry>({ active: "", accounts: [] });
  const [identityEmail, setIdentityEmail] = useState<string | null>(null);
  const [connSyncStatus, setConnSyncStatus] =
    useState<"off" | "idle" | "syncing" | "error">("off");
  const [connSyncError, setConnSyncError] = useState<string | null>(null);
  /** the whole connections file, so saving one connection keeps the rest */
  const connRef = useRef<{ patreon: PatreonConfig; discord: DiscordCfg;
    google: GoogleCfg }>({
      patreon: patreonDefaults(), discord: discordDefaults(),
      google: googleDefaults(),
    });
  /** set once the cloud-sync helpers exist below (declaration order) */
  const connChangedRef = useRef<() => void>(() => {});
  const [lastAction, setLastAction] = useState("—");
  const [undoN, setUndoN] = useState(0);
  const [redoN, setRedoN] = useState(0);
  const undoStack = useRef<{ desc: string; data: AppData }[]>([]);
  const redoStack = useRef<{ desc: string; data: AppData }[]>([]);
  const dataRef = useRef(data);
  dataRef.current = data;

  /* ---- boot load (with schema migration) ---- */
  useEffect(() => {
    (async () => {
      // the account registry decides WHERE everything else loads from
      const reg = await loadRegistry();
      setAccountPrefix(reg.active ? `accounts/${reg.active}/` : "");
      setRegistry(reg);
      const idSt = await initIdentity();     // Google identity session
      if (idSt) {
        setIdentityEmail(idSt.email);
        setConnSyncStatus("idle");
      }
      const raw = await loadJson<unknown>("medici-data");
      const s = await loadJson<Settings>("medici-settings");
      const conn = await loadJson<{ patreon?: PatreonConfig;
        discord?: DiscordCfg; google?: GoogleCfg }>("medici-connections");
      const migrated = migrateData(raw);
      if (migrated) setData(migrated);
      if (s) setSettingsState({ ...DEFAULT_SETTINGS, ...s });
      if (conn?.patreon) {
        const pc = { ...patreonDefaults(), ...conn.patreon };
        connRef.current.patreon = pc;
        setPatreonState(pc);
      }
      if (conn?.discord) {
        const dc = { ...discordDefaults(), ...conn.discord };
        connRef.current.discord = dc;
        setDiscordCfg(dc);
      }
      if (conn?.google) {
        const gc = { ...googleDefaults(), ...conn.google };
        connRef.current.google = gc;
        setGoogle(gc);
      }
      const an = await loadJson<AnalyticsData>("medici-analytics");
      if (an?.events) setAnalytics({ ...blankAnalytics(), ...an });
      const ds = await loadJson<DiscordState>("medici-discord");
      if (ds?.members) setDiscordState({ ...blankDiscordState(), ...ds });
      setLoading(false);
    })();
  }, []);

  /* ---- debounced autosave + daily backup ---- */
  const saveTimer = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (loading) return;
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void saveJson("medici-data", data);
      void saveDailyBackup(data);       // one dated copy per day, keep 14
    }, 400);
  }, [data, loading]);
  useEffect(() => {
    if (loading) return;
    void saveJson("medici-settings", settings);
  }, [settings, loading]);

  const stamp = () =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const act = useCallback((desc: string) =>
    setLastAction(`${desc} (${stamp()})`), []);

  /** Snapshot BEFORE every mutation (the V7 rule). Coalesce merges
   *  rapid same-description checkpoints (slider-style edits). */
  const checkpoint = useCallback((desc: string, coalesce = false) => {
    const top = undoStack.current[undoStack.current.length - 1];
    if (!(coalesce && top?.desc === desc)) {
      undoStack.current.push({
        desc,
        data: JSON.parse(JSON.stringify(dataRef.current)) as AppData,
      });
      if (undoStack.current.length > MAX_UNDO) undoStack.current.shift();
    }
    redoStack.current = [];
    setUndoN(undoStack.current.length);
    setRedoN(0);
    act(desc);
  }, [act]);

  const undo = useCallback(() => {
    const entry = undoStack.current.pop();
    if (!entry) return;
    redoStack.current.push({
      desc: entry.desc,
      data: JSON.parse(JSON.stringify(dataRef.current)) as AppData,
    });
    setData(entry.data);
    setUndoN(undoStack.current.length);
    setRedoN(redoStack.current.length);
    setLastAction(`Undid: ${entry.desc} (${stamp()})`);
  }, []);

  const redo = useCallback(() => {
    const entry = redoStack.current.pop();
    if (!entry) return;
    undoStack.current.push({
      desc: entry.desc,
      data: JSON.parse(JSON.stringify(dataRef.current)) as AppData,
    });
    setData(entry.data);
    setUndoN(undoStack.current.length);
    setRedoN(redoStack.current.length);
    setLastAction(`Redid: ${entry.desc} (${stamp()})`);
  }, []);

  /** Patreon config persists IMMEDIATELY (never debounced): tokens
   *  rotate on refresh and a lost rotation strands the connection. */
  const persistPatreon = useCallback((c: PatreonConfig) => {
    connRef.current = { ...connRef.current, patreon: c };
    setPatreonState(c);
    void saveJson("medici-connections", connRef.current);
    connChangedRef.current();        // rotations ride to the cloud too
  }, []);

  const persistDiscordCfg = useCallback((c: DiscordCfg) => {
    connRef.current = { ...connRef.current, discord: c };
    setDiscordCfg(c);
    void saveJson("medici-connections", connRef.current);
    connChangedRef.current();
  }, []);

  const persistDiscordState = useCallback((s: DiscordState) => {
    setDiscordState(s);
    void saveJson("medici-discord", s);
  }, []);

  /** Google tokens rotate on refresh — persist IMMEDIATELY. */
  const persistGoogle = useCallback((c: GoogleCfg) => {
    connRef.current = { ...connRef.current, google: c };
    setGoogle(c);
    void saveJson("medici-connections", connRef.current);
    connChangedRef.current();
  }, []);

  /** analytics saves always go through here so state + file agree */
  const persistAnalytics = useCallback((an: AnalyticsData) => {
    setAnalytics(an);
    void saveJson("medici-analytics", an);
  }, []);

  /* ---- connections cloud sync (TSMR §5c) ---- */

  type Conns = typeof connRef.current;

  const parseConns = useCallback((raw: unknown): Conns | null => {
    const c = raw as Partial<Conns> | null;
    if (!c || typeof c !== "object" || !("patreon" in c)) return null;
    return {
      patreon: { ...patreonDefaults(), ...c.patreon },
      discord: { ...discordDefaults(), ...c.discord },
      google: { ...googleDefaults(), ...c.google },
    };
  }, []);

  const hasLocalConns = useCallback(() => {
    const c = connRef.current;
    return c.patreon.linked || c.discord.linked || c.google.linked
      || c.patreon.clientId !== "";
  }, []);

  /** Adopt cloud connections: the Patreon/Discord/YouTube links land
   *  here exactly as they were linked elsewhere. Saves locally
   *  WITHOUT re-marking the sync dirty. */
  const applyPulledConns = useCallback((c: Conns) => {
    connRef.current = c;
    setPatreonState(c.patreon);
    setDiscordCfg(c.discord);
    setGoogle(c.google);
    void saveJson("medici-connections", c);
  }, []);

  const onConnSyncDone = useCallback((r: SyncResult<Conns> | Error) => {
    if (r instanceof Error) {
      setConnSyncStatus(identityState() ? "error" : "off");
      setConnSyncError(r.message);
      return;
    }
    if (r.action === "pull" && r.data) applyPulledConns(r.data);
    setConnSyncStatus(identityState() ? "idle" : "off");
    setConnSyncError(null);
  }, [applyPulledConns]);

  /** Every connections change (new link, token rotation) schedules a
   *  debounced push to the signed-in account's Drive. */
  const connChanged = useCallback(() => {
    scheduleConnSync(
      () => ({ local: connRef.current, hasLocal: hasLocalConns() }),
      parseConns, onConnSyncDone);
  }, [hasLocalConns, parseConns, onConnSyncDone]);
  connChangedRef.current = connChanged;

  const store = useMemo<Store>(() => {
    const patch = (fn: (d: AppData) => AppData) => setData((d) => fn(d));

    /** shared import/sync application: guardrail + merge + checkpoint */
    const applyIncoming = (
      incoming: CsvPatron[], force: boolean, desc: string,
    ): ImportSummary => {
      const existing = data.demo ? [] : data.patrons;
      const prevListed = existing.filter((p) => p.inLastImport).length;
      const seen = new Set(incoming.map((c) => c.id));
      const missing = existing.filter(
        (p) => p.inLastImport && !seen.has(p.id)).length;
      const summary: ImportSummary = {
        added: incoming.filter(
          (c) => !existing.some((p) => p.id === c.id)).length,
        updated: incoming.length,
        missing,
        total: incoming.length,
      };
      if (!force && prevListed >= 20 && missing > prevListed * 0.1) {
        throw new ImportNeedsConfirm(summary);
      }
      checkpoint(desc);
      patch((d) => ({
        ...d,
        demo: false,
        patrons: mergeImport(existing, incoming),
        deliveries: d.demo ? [] : d.deliveries,
        workStatus: d.demo ? {} : d.workStatus,
        ...(d.demo ? defaultCollections() : {}),
        lastImport: new Date().toISOString(),
      }));
      return summary;
    };

    // the user's Combine rules fold groups at the store boundary, so
    // every page sees aliased tiers without knowing about the rules
    const hasMerge = !!data.tierMerge
      && Object.keys(data.tierMerge).length > 0;
    const patrons = hasMerge
      ? data.patrons.map((p) => {
          const g = groupAlias(data.tierMerge, p.tier);
          return g === p.tier ? p : { ...p, tier: g };
        })
      : data.patrons;
    const excluded = new Set(data.tierExcluded ?? []);
    const prices = tierPrices(patrons);
    const tiers = [...prices.keys()]
      .filter((t) => !excluded.has(t))
      .sort((a, b) => (prices.get(b) ?? 0) - (prices.get(a) ?? 0));

    return {
      loading,
      demo: data.demo,
      lastImport: data.lastImport,
      storageKind,
      patrons,
      rewards: data.rewards,
      deliveries: data.deliveries,
      workStatus: data.workStatus,
      scrolls: data.scrolls,
      pickers: data.pickers,
      events: data.events,
      landmarkRules: data.landmarkRules,
      landmarkAcks: data.landmarkAcks,
      landmarkSeen: data.landmarkSeen,
      accounting: data.accounting,
      tierMerge: data.tierMerge ?? {},
      tierExcluded: data.tierExcluded ?? [],
      baseTiers: [...new Set(data.patrons.map((p) => p.tier))]
        .sort((a, b) => a.toLowerCase() < b.toLowerCase() ? -1 : 1),
      tiers,
      mutate: (desc, changes, coalesce = false) => {
        checkpoint(desc, coalesce);
        patch((d) => ({ ...d, ...changes }));
      },
      lastAction,
      canUndo: undoN > 0,
      canRedo: redoN > 0,
      settings,
      setSettings: (c) => setSettingsState((s) => ({ ...s, ...c })),
      undo, redo, act,
      setNote: (id, icon, short, long) => {
        const name = data.patrons.find((p) => p.id === id)?.name ?? "?";
        checkpoint(`Note for ${name}`);
        patch((d) => ({
          ...d,
          patrons: d.patrons.map((p) => p.id === id
            ? { ...p, noteIcon: icon, noteShort: short,
                noteLong: long ?? p.noteLong }
            : p),
        }));
      },
      setStatus: (key, status) => {
        checkpoint(`Set status '${status || "clear"}'`, true);
        patch((d) => {
          const workStatus = { ...d.workStatus };
          if (status) workStatus[key] = status;
          else delete workStatus[key];
          return { ...d, workStatus };
        });
      },
      deliver: (key, period) => {
        checkpoint("Deliver 1 reward", true);
        const { patronId, rewardId } = pairOf(key);
        patch((d) => {
          const workStatus = { ...d.workStatus };
          delete workStatus[key];
          return {
            ...d, workStatus,
            deliveries: [...d.deliveries, {
              patronId, rewardId, period,
              date: new Date().toISOString().slice(0, 10),
            }],
          };
        });
      },
      undoDeliver: (key) => {
        checkpoint("Undo 1 delivery", true);
        patch((d) => {
          const drop = new Set(newestIndices(d.deliveries, key, 1));
          if (!drop.size) return d;
          return {
            ...d,
            deliveries: d.deliveries.filter((_, i) => !drop.has(i)),
          };
        });
      },
      trimDeliveries: (items) => {
        const total = items.reduce((a, x) => a + x.excess, 0);
        checkpoint(`Clean up ${total} over-deliver(ies)`);
        patch((d) => {
          const drop = new Set<number>();
          for (const { key, excess } of items) {
            for (const i of newestIndices(d.deliveries, key, excess)) {
              drop.add(i);
            }
          }
          return {
            ...d,
            deliveries: d.deliveries.filter((_, i) => !drop.has(i)),
          };
        });
      },
      addReward: (r) => {
        checkpoint(`Add reward '${r.name}'`);
        patch((d) => {
          const id = "r" + (Math.max(0,
            ...d.rewards.map((x) => Number(x.id.slice(1)) || 0)) + 1);
          return { ...d, rewards: [...d.rewards, { ...r, id }] };
        });
      },
      updateReward: (r) => {
        checkpoint(`Edit reward '${r.name}'`);
        patch((d) => ({
          ...d, rewards: d.rewards.map((x) => (x.id === r.id ? r : x)),
        }));
      },
      deleteReward: (id) => {
        checkpoint("Delete reward");
        // delivery history is kept (V7 behaviour) — the derived
        // ledger simply stops showing rows for a missing reward
        patch((d) => ({
          ...d, rewards: d.rewards.filter((x) => x.id !== id),
        }));
      },
      importCsv: (text, force = false) => {
        const incoming = readPatreonCsv(text);
        return applyIncoming(incoming, force,
          `Import ${incoming.length} members from CSV`);
      },
      patreon,
      syncing,
      linkPatreon: async (fields) => {
        const cfg: PatreonConfig = {
          ...patreon, ...fields, linked: false,
        };
        persistPatreon(cfg);
        const campaign = await discoverCampaign(cfg, persistPatreon);
        persistPatreon({ ...cfg, linked: true });
        act(`Linked Patreon campaign '${campaign.name || campaign.id}'`);
        return campaign.name || campaign.id;
      },
      unlinkPatreon: () => {
        persistPatreon(patreonDefaults());
        act("Unlinked Patreon");
      },
      analytics,
      historySyncing,
      honourGroups: analytics.events.length
        ? highestTierGroups(data.patrons, analytics.events,
            analytics.campaignCurrency)
        : {},
      downloadHistory: async () => {
        if (!patreon.linked) throw new Error("Link Patreon first.");
        setHistorySyncing({ done: 0, total: 0 });
        try {
          const cfg = { ...patreon };
          const meta = await fetchCampaignMeta(cfg, persistPatreon);
          const events = await fetchPledgeEvents(cfg, persistPatreon,
            (done, total) => setHistorySyncing({ done, total }));
          let posts: AnalyticsData["posts"] = [];
          try {
            posts = await fetchPosts(cfg, persistPatreon);
          } catch { /* posts are a bonus, never fail the download */ }
          const an: AnalyticsData = {
            ...analytics,          // keeps socialPosts + ytRevenue
            campaignCurrency: meta.currency,
            patronCount: meta.patronCount,
            events, posts,
            downloadedAt: new Date().toISOString(),
          };
          persistAnalytics(an);
          act(`Downloaded payment history (${events.length.toLocaleString()} events)`);
          return events.length;
        } finally {
          setHistorySyncing(null);
        }
      },
      syncPatreon: async (force = false) => {
        // read through connRef: a cloud pull may have just adopted
        // fresher tokens than this memo's snapshot
        if (!connRef.current.patreon.linked) {
          throw new Error("Link Patreon first.");
        }
        setSyncing(0);
        try {
          const cfg = { ...connRef.current.patreon };
          const incoming = await fetchMembers(
            cfg, persistPatreon, setSyncing);
          const summary = applyIncoming(incoming, force,
            `Patreon sync (${incoming.length} members)`);
          persistPatreon({
            ...cfg, lastSync: new Date().toISOString(),
          });
          return summary;
        } finally {
          setSyncing(null);
        }
      },
      resetData: () => {
        checkpoint("Factory reset (back to demo data)");
        setData(seedData());
      },
      /* ---- undo history & landmarks ---- */
      undoHistory: () =>
        undoStack.current.map((e) => e.desc).reverse(),
      undoSteps: (n) => {
        for (let i = 0; i < n; i++) undo();
      },
      baselineLandmarks: (seen, acks) =>
        patch((d) => ({ ...d, landmarkSeen: seen, landmarkAcks: acks })),
      /* ---- accounts & Google identity ---- */
      accounts: registry.accounts,
      activeAccount: registry.active,
      addAccount: async (name) => {
        cancelScheduledSync();
        resetIdentity();
        const id = "acct-" + Date.now().toString(36);
        await saveRegistry({
          active: id,
          accounts: [...registry.accounts, { id, name }],
        });
        window.location.reload();     // boot into the fresh account
      },
      switchAccount: async (id) => {
        if (id === registry.active) return;
        cancelScheduledSync();        // never push into the wrong repo
        resetIdentity();
        await saveRegistry({ ...registry, active: id });
        window.location.reload();     // in-place relaunch
      },
      identityEmail,
      identityReady: identityConfigured(),
      connSyncStatus,
      connSyncError,
      signInAccount: async () => {
        try {
          const st = await authenticate();
          const existing = registry.accounts.find(
            (a) => a.email && a.email === st.email);
          const activeRow = registry.accounts.find(
            (a) => a.id === registry.active);

          if (existing && existing.id === registry.active) {
            // fresh tokens for the account already on screen
            await adoptIdentity(st);
          } else if (existing) {
            // that identity has its own repository — switch to it
            cancelScheduledSync();
            resetIdentity();
            setAccountPrefix(existing.id
              ? `accounts/${existing.id}/` : "");
            await adoptIdentity(st);  // lands in the TARGET repo
            await saveRegistry({ ...registry, active: existing.id });
            window.location.reload();
            return st.email;
          } else if (!activeRow?.email) {
            // this account has no Google yet: link it in place
            await adoptIdentity(st);
            await saveRegistry({
              ...registry,
              accounts: registry.accounts.map((a) =>
                a.id === registry.active
                  ? { ...a, email: st.email } : a),
            });
            setRegistry((r) => ({
              ...r,
              accounts: r.accounts.map((a) =>
                a.id === registry.active
                  ? { ...a, email: st.email } : a),
            }));
          } else {
            // a brand-new identity → its own fresh repository; its
            // boot sync then pulls that account's cloud connections
            cancelScheduledSync();
            resetIdentity();
            const id = "acct-" + Date.now().toString(36);
            await saveRegistry({
              active: id,
              accounts: [...registry.accounts,
                { id, name: st.email, email: st.email }],
            });
            setAccountPrefix(`accounts/${id}/`);
            await adoptIdentity(st);
            window.location.reload();
            return st.email;
          }
          setIdentityEmail(st.email);
          setConnSyncStatus("syncing");
          try {
            onConnSyncDone(await runConnSync(
              connRef.current, hasLocalConns(), parseConns));
          } catch (e) {
            onConnSyncDone(e as Error);
          }
          act(`Signed in with Google (${st.email})`);
          return st.email;
        } catch (e) {
          setConnSyncStatus(identityState() ? "error" : "off");
          setConnSyncError(e instanceof Error ? e.message : String(e));
          return null;
        }
      },
      signOutAccount: async () => {
        await signOutIdentity();      // local only — the cloud stays
        setIdentityEmail(null);
        setConnSyncStatus("off");
        setConnSyncError(null);
        act("Signed out of Google (this computer only)");
      },
      syncConnections: async () => {
        setConnSyncStatus("syncing");
        try {
          onConnSyncDone(await runConnSync(
            connRef.current, hasLocalConns(), parseConns));
        } catch (e) {
          onConnSyncDone(e as Error);
        }
      },
      addChartNote: (date, label) => {
        persistAnalytics({
          ...analytics,
          notes: [...(analytics.notes ?? []), [date, label]],
        });
        act("Pin chart note");
      },
      /* ---- Google / YouTube ---- */
      google,
      googleBusy,
      linkGoogle: async (fields) => {
        const cfg: GoogleCfg = { ...google, ...fields, linked: false };
        persistGoogle(cfg);
        setGoogleBusy("Waiting for the browser consent…");
        try {
          const authed = await oauthAuthorize(cfg, persistGoogle);
          const { cfg: withChannel } =
            await fetchMyChannel(authed, persistGoogle);
          persistGoogle({ ...withChannel, linked: true });
          act(`Linked Google — YouTube channel '${withChannel.channelTitle}'`);
          return withChannel.channelTitle;
        } finally {
          setGoogleBusy(null);
        }
      },
      unlinkGoogle: () => {
        persistGoogle(googleDefaults());
        act("Unlinked Google — tokens forgotten");
      },
      syncGoogle: async () => {
        if (!google.linked) throw new Error("Link Google first.");
        setGoogleBusy("Syncing uploads…");
        try {
          const uploads = await fetchUploads(google, persistGoogle);
          setGoogleBusy("Syncing revenue…");
          const now = new Date();
          const start = `${now.getFullYear() - 3}-01`;
          const end = now.toISOString().slice(0, 7);
          let revenue: Record<string, number> = {};
          let months = 0;
          try {
            revenue = await fetchMonthlyRevenue(
              google, persistGoogle, start, end);
            months = Object.keys(revenue).length;
          } catch { /* unmonetised channel / missing scope: uploads still land */ }
          const byId = new Map<string, SocialPost>(
            analytics.socialPosts.map((p) => [p[2] || p[0] + p[1], p]));
          for (const p of uploads) byId.set(p[2] || p[0] + p[1], p);
          persistAnalytics({
            ...analytics,
            socialPosts: [...byId.values()].sort(),
            ytRevenue: { ...analytics.ytRevenue, ...revenue },
          });
          act(`Google sync (${uploads.length} videos, ${months} revenue months)`);
          return { videos: uploads.length, months };
        } finally {
          setGoogleBusy(null);
        }
      },
      fetchSocial: async (ref) => {
        setGoogleBusy("Fetching uploads feed…");
        try {
          const posts = await fetchYoutubeUploads(ref);
          const byId = new Map<string, SocialPost>(
            analytics.socialPosts.map((p) => [p[2] || p[0] + p[1], p]));
          const before = byId.size;
          for (const p of posts) byId.set(p[2] || p[0] + p[1], p);
          persistAnalytics({
            ...analytics, socialPosts: [...byId.values()].sort(),
          });
          const added = byId.size - before;
          act(`YouTube feed fetch (${added} new video${added === 1 ? "" : "s"})`);
          return added;
        } finally {
          setGoogleBusy(null);
        }
      },
      /* ---- Discord ---- */
      discordCfg,
      discordState,
      discordTiers: data.discordTiers,
      discordAllowed: data.discordAllowed,
      discordChecking,
      linkDiscord: async (fields) => {
        const cfg: DiscordCfg = { ...fields, linked: false };
        persistDiscordCfg(cfg);
        setDiscordChecking(0);
        try {
          const members = await fetchGuildMembers(
            cfg.botToken, cfg.guildId, setDiscordChecking);
          persistDiscordCfg({ ...cfg, linked: true });
          persistDiscordState({
            members, lastCheck: new Date().toISOString(),
          });
          act(`Linked Discord server (${members.length} members)`);
          return members.length;
        } finally {
          setDiscordChecking(null);
        }
      },
      unlinkDiscord: () => {
        persistDiscordCfg(discordDefaults());
        persistDiscordState(blankDiscordState());
        act("Unlinked Discord — bot token forgotten");
      },
      checkDiscord: async () => {
        const dc = connRef.current.discord;
        if (!dc.linked) throw new Error("Link the Discord bot first.");
        setDiscordChecking(0);
        try {
          const members = await fetchGuildMembers(
            dc.botToken, dc.guildId, setDiscordChecking);
          persistDiscordState({
            members, lastCheck: new Date().toISOString(),
          });
          act(`Discord check (${members.length} members)`);
          return members.length;
        } finally {
          setDiscordChecking(null);
        }
      },
      kickDiscord: async (memberId) => {
        await kickGuildMember(
          discordCfg.botToken, discordCfg.guildId, memberId);
        persistDiscordState({
          ...discordState,
          members: discordState.members.filter((m) => m.id !== memberId),
        });
        act("Removed a member from the Discord server");
      },
    };
  }, [data, settings, patreon, syncing, analytics, historySyncing,
      discordCfg, discordState, discordChecking, google, googleBusy,
      registry, identityEmail, connSyncStatus, connSyncError,
      lastAction, loading, undoN, redoN, checkpoint, undo, redo, act,
      persistPatreon, persistDiscordCfg, persistDiscordState,
      persistGoogle, persistAnalytics, parseConns, hasLocalConns,
      applyPulledConns, onConnSyncDone]);

  // dev-only handle for automated testing from the console
  useEffect(() => {
    if (import.meta.env.DEV) {
      (window as unknown as Record<string, unknown>).__medici = store;
    }
  }, [store]);

  // auto-refresh stale data on launch (V7 "consider fresh for")
  const storeRef = useRef(store);
  storeRef.current = store;
  const autoRan = useRef(false);
  useEffect(() => {
    if (loading || autoRan.current) return;
    autoRan.current = true;
    const stale = (iso: string, h: number) =>
      !iso || (Date.now() - new Date(iso).getTime()) / 3.6e6 > h;
    const s = storeRef.current;
    void (async () => {
      // cloud connections FIRST: a pull may bring fresher Patreon
      // tokens (rotated on another machine) before any sync runs
      if (identityState()) {
        setConnSyncStatus("syncing");
        try {
          onConnSyncDone(await runConnSync(
            connRef.current, hasLocalConns(), parseConns));
        } catch (e) {
          onConnSyncDone(e as Error);
        }
      }
      try {
        if (connRef.current.patreon.linked
            && stale(connRef.current.patreon.lastSync,
              settings.freshHours)) {
          await s.syncPatreon();
        }
      } catch { /* guardrail/offline: leave it for a manual sync */ }
      try {
        if (discordCfg.linked
            && stale(discordState.lastCheck, settings.discordFreshHours)) {
          await s.checkDiscord();
        }
      } catch { /* quiet — the page shows the stale timestamp */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside StoreProvider");
  return s;
}

export { computeLedger };
