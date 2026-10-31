/** Patreon members-CSV import: a small RFC-4180 parser plus the
 *  column mapping (defensive — by header name, tolerant of missing
 *  columns, since Patreon shuffles its export now and then).
 *  Tier names are FOLDED into their base groups at import (V8
 *  decision: the folded group IS the tier everywhere). */
import { tierGroup } from "../logic/core";
import type { Patron } from "./types";

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      row.push(cell); cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.length > 1 || row[0] !== "") rows.push(row);
      row = [];
    } else cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const num = (s: string) => {
  const n = parseFloat((s || "").replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : 0;
};

const isoDate = (s: string) => {
  if (!s) return "";
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10);
};

export interface CsvPatron {
  id: string;
  name: string;
  email: string;
  tier: string;
  status: string;
  pays: "Monthly" | "Annual";
  pledge: number;
  lifetime: number;
  since: string;
  /** handle — CSVs carry it; API rows leave it so merges preserve it */
  discord?: string;
  /** Discord user id — API syncs carry it; CSVs leave it */
  discordId?: string;
}

export function readPatreonCsv(text: string): CsvPatron[] {
  const rows = parseCsv(text);
  if (rows.length < 2) throw new Error("No rows found in that CSV.");
  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => {
    for (const n of names) {
      const i = headers.indexOf(n.toLowerCase());
      if (i >= 0) return i;
    }
    return -1;
  };
  const cName = col("name");
  const cEmail = col("email");
  const cStatus = col("patron status");
  const cFree = col("free member");
  const cLifetime = col("lifetime amount", "lifetime $");
  const cPledge = col("pledge amount", "pledge $");
  const cFreq = col("charge frequency");
  const cTier = col("tier");
  const cSince = col("patronage since date", "patron since");
  const cUserId = col("user id", "patreon user id");
  const cDiscord = col("discord");
  if (cName < 0 || cUserId < 0) {
    throw new Error(
      "That doesn't look like a Patreon members export — no Name / " +
      "User ID columns. Export it from patreon.com → Audience → " +
      "Relationship manager → Download CSV.");
  }
  const out: CsvPatron[] = [];
  for (const r of rows.slice(1)) {
    const get = (i: number) => (i >= 0 && i < r.length ? r[i].trim() : "");
    const userId = get(cUserId);
    if (!userId) continue;
    const free = get(cFree).toLowerCase() === "yes"
      || get(cStatus).toLowerCase() === "free member";
    out.push({
      id: `id:${userId}`,
      name: get(cName) || `(no name — ${userId})`,
      email: get(cEmail),
      tier: free ? "Free" : tierGroup(get(cTier)),
      status: free ? "Free member" : (get(cStatus) || "?"),
      pays: get(cFreq).toLowerCase().startsWith("annual")
        ? "Annual" : "Monthly",
      pledge: num(get(cPledge)),
      lifetime: num(get(cLifetime)),
      since: isoDate(get(cSince)),
      discord: get(cDiscord),
    });
  }
  if (!out.length) throw new Error("The CSV parsed but held no members.");
  return out;
}

/** Merge an import into existing patrons: Patreon-sourced fields
 *  refresh, APP-RECORDED fields survive (the core V7 invariant).
 *  Patrons missing from the import are kept, flagged inLastImport
 *  false, with their last-known pledge/tier preserved. */
export function mergeImport(existing: Patron[], incoming: CsvPatron[]): Patron[] {
  const byId = new Map(existing.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const out: Patron[] = [];
  for (const c of incoming) {
    seen.add(c.id);
    const old = byId.get(c.id);
    out.push({
      ...c,
      // each source refreshes only the Discord field it knows about
      discord: c.discord ?? old?.discord ?? "",
      discordId: c.discordId ?? old?.discordId ?? "",
      inLastImport: true,
      // app-recorded fields: carried over, never from the CSV
      noteIcon: old?.noteIcon ?? "",
      noteShort: old?.noteShort ?? "",
      noteLong: old?.noteLong ?? "",
      scrollName: old?.scrollName ?? "",
      hideFromScroll: old?.hideFromScroll ?? false,
      monthsAdjust: old?.monthsAdjust ?? 0,
    });
  }
  for (const p of existing) {
    if (!seen.has(p.id)) out.push({ ...p, inLastImport: false });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
