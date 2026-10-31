import { APP_VERSION } from "../version";
/** Temporary fill-in data for UI building — no real database yet.
 *  Shapes mirror what the real store will hold, values are invented
 *  (tier names deliberately generic: nothing campaign-specific ships
 *  in source). */

/** Real campaigns name their own tiers — any string is a tier; the
 *  five below are just the demo seed. */
export type Tier = string;

export interface Patron {
  id: string;
  name: string;
  email: string;
  tier: Tier;
  status: "Active patron" | "Former patron" | "Free member";
  pays: "Monthly" | "Annual";
  pledge: number;
  lifetime: number;
  monthsPaid: number;
  since: string; // ISO date
  discord: string;
  inScroll: boolean;
  noteIcon: string;
  noteShort: string;
}

export const TIERS: { name: Tier; price: number; chip: string; dot: string }[] = [
  { name: "Legend", price: 100, chip: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300", dot: "bg-violet-500" },
  { name: "Gold",   price: 25,  chip: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",     dot: "bg-amber-500" },
  { name: "Silver", price: 10,  chip: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300",             dot: "bg-sky-500" },
  { name: "Bronze", price: 3,   chip: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300", dot: "bg-orange-500" },
  { name: "Free",   price: 0,   chip: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",         dot: "bg-gray-400" },
];

/** Palette for tiers that aren't in the demo set (real campaigns
 *  name their own) — stable colour per name. */
const EXTRA_CHIPS = [
  { chip: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300", dot: "bg-rose-500" },
  { chip: "bg-teal-100 text-teal-800 dark:bg-teal-950 dark:text-teal-300", dot: "bg-teal-500" },
  { chip: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300", dot: "bg-indigo-500" },
  { chip: "bg-lime-100 text-lime-800 dark:bg-lime-950 dark:text-lime-300", dot: "bg-lime-600" },
  { chip: "bg-fuchsia-100 text-fuchsia-800 dark:bg-fuchsia-950 dark:text-fuchsia-300", dot: "bg-fuchsia-500" },
  { chip: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-300", dot: "bg-cyan-500" },
];

export const tierMeta = (t: string) => {
  const known = TIERS.find((x) => x.name === t);
  if (known) return known;
  let h = 0;
  for (const ch of t) h = (h * 31 + ch.charCodeAt(0)) | 0;
  const extra = EXTRA_CHIPS[Math.abs(h) % EXTRA_CHIPS.length];
  return { name: t as Tier, price: 0, ...extra };
};

const FIRST = ["Aria", "Ben", "Cleo", "Dmitri", "Elena", "Felix", "Grace",
  "Hugo", "Iris", "Jonas", "Kira", "Liam", "Mara", "Noah", "Opal", "Pavel",
  "Quinn", "Rosa", "Sam", "Tess", "Umar", "Vera", "Wes", "Xena", "Yuki",
  "Zane", "Astrid", "Bram", "Carys", "Dane"];
const LAST = ["Abbott", "Byrne", "Castillo", "Dorsey", "Eriksen", "Fontaine",
  "Garner", "Holt", "Ivanov", "Jensen", "Kovacs", "Lindqvist", "Marsh",
  "Nakamura", "Okafor", "Petrov", "Quintana", "Reyes", "Solberg", "Tanaka"];
const HANDLES = ["pixelpaw", "inkdrop", "doodlebug", "artfox", "sketchy",
  "brushbot", "tooncat", "shadeling", "linework", "chroma"];
const NOTE_ICONS = ["⭐", "❤️", "🚩", "👀", "🎁", ""];
const NOTE_SHORTS = ["VIP — ships intl", "asked about refund", "mod on Discord",
  "new — welcome sent", "print owed", ""];

/** deterministic pseudo-random so the UI looks the same every run */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

function makePatrons(count: number): Patron[] {
  const r = rng(42);
  const out: Patron[] = [];
  for (let i = 0; i < count; i++) {
    // skew toward the cheap end, like a real campaign (lots of Free)
    const tier = TIERS[TIERS.length - 1 - Math.floor(r() * r() * TIERS.length)];
    const first = FIRST[Math.floor(r() * FIRST.length)];
    const last = LAST[Math.floor(r() * LAST.length)];
    const name = r() < 0.2
      ? HANDLES[Math.floor(r() * HANDLES.length)] + Math.floor(r() * 99)
      : `${first} ${last}`;
    const status = tier.name === "Free" ? "Free member"
      : r() < 0.18 ? "Former patron" : "Active patron";
    const pays = r() < 0.3 ? "Annual" : "Monthly";
    const months = Math.floor(r() * 40);
    const pledge = tier.price * (pays === "Annual" ? 10.2 : 1);
    const sinceYear = 2023 + Math.floor(r() * 4);
    const since = `${sinceYear}-${String(1 + Math.floor(r() * 12)).padStart(2, "0")}-${String(1 + Math.floor(r() * 28)).padStart(2, "0")}`;
    const hasNote = r() < 0.18;
    out.push({
      id: `id:${1000 + i}`,
      name,
      email: `${name.toLowerCase().replace(/[^a-z0-9]/g, ".")}@example.com`,
      tier: tier.name,
      status,
      pays,
      pledge: Math.round(pledge * 100) / 100,
      lifetime: Math.round(tier.price * months * 100) / 100,
      monthsPaid: months,
      since,
      discord: r() < 0.4 ? `${name.split(" ")[0].toLowerCase()}#${1000 + Math.floor(r() * 9000)}` : "",
      inScroll: tier.name !== "Free" && r() < 0.85,
      noteIcon: hasNote ? NOTE_ICONS[Math.floor(r() * NOTE_ICONS.length)] : "",
      noteShort: hasNote ? NOTE_SHORTS[Math.floor(r() * NOTE_SHORTS.length)] : "",
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

export const PATRONS = makePatrons(64);

/* ---- fulfilment: rewards, statuses, ledger ---- */

export interface Reward {
  id: string;
  name: string;
  freq: "Every month" | "Every year paid for" | "One time";
  tiers: Tier[];
}

export const REWARDS: Reward[] = [
  { id: "r1", name: "Yearly signed print", freq: "Every year paid for", tiers: ["Gold", "Legend"] },
  { id: "r2", name: "Custom avatar", freq: "One time", tiers: ["Legend"] },
  { id: "r3", name: "Monthly wallpaper pack", freq: "Every month", tiers: ["Silver", "Gold", "Legend"] },
];

export interface WorkStatus {
  name: string;
  chip: string; // tailwind classes for the chip
}

export const WORK_STATUSES: WorkStatus[] = [
  { name: "In progress", chip: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" },
  { name: "Waiting for info", chip: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300" },
  { name: "Ordered", chip: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-300" },
];

export interface LedgerRow {
  key: string;          // patronId::rewardId
  patronId: string;
  rewardId: string;
  due: number;
  delivered: number;
  status: string;       // "" = none; "Delivered" is implied when done
  honoured?: Tier;      // best tier ever held, when honouring is on
}

/** invented ledger: who is owed what, some part-delivered */
export function makeLedger(patrons: Patron[]): LedgerRow[] {
  const r = rng(7);
  const out: LedgerRow[] = [];
  for (const p of patrons) {
    if (p.status === "Free member") continue;
    for (const rw of REWARDS) {
      if (!rw.tiers.includes(p.tier)) continue;
      const due = rw.freq === "One time" ? 1
        : rw.freq === "Every year paid for"
          ? Math.floor(p.monthsPaid / 12)
          : Math.min(3, p.monthsPaid);
      if (due <= 0) continue;
      const delivered = Math.min(due, Math.floor(r() * (due + 1)));
      const status = delivered >= due ? ""
        : r() < 0.3 ? WORK_STATUSES[Math.floor(r() * WORK_STATUSES.length)].name : "";
      out.push({
        key: `${p.id}::${rw.id}`,
        patronId: p.id,
        rewardId: rw.id,
        due,
        delivered,
        status,
      });
    }
  }
  // a few OVER-delivered rows (bulk-deliver leftovers) so the
  // clean-up dialog has work to do
  out[3] && (out[3].delivered = out[3].due + 2);
  out[9] && (out[9].delivered = out[9].due + 1);
  out[15] && (out[15].delivered = out[15].due + 3);
  return out;
}

export const CAMPAIGN = {
  onFile: PATRONS.length,
  activePaid: PATRONS.filter((p) => p.status === "Active patron").length,
  free: PATRONS.filter((p) => p.status === "Free member").length,
  lastSync: "26 min ago",
  linked: true,
  version: APP_VERSION,
};
