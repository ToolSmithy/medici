/** Discord bot API + patron cross-check (ported from V7
 *  ph_discord_api.py). The bot needs to be IN the server with the
 *  Server Members Intent enabled; kicking additionally needs Kick
 *  Members and a role above the target's. */
import type { Patron } from "../data/types";
import { isActive } from "../logic/core";
import { httpJson } from "./http";

const DISCORD_API = "https://discord.com/api/v10";

/** Bot connection config — lives in the connections file beside the
 *  Patreon tokens, never in undo. */
export interface DiscordCfg {
  botToken: string;
  guildId: string;
  linked: boolean;
}

export const discordDefaults = (): DiscordCfg =>
  ({ botToken: "", guildId: "", linked: false });

/** The fetched member list — its own file, outside undo (it's a
 *  cache of Discord's truth, not the user's work). */
export interface DiscordState {
  members: DiscordMember[];
  lastCheck: string;         // ISO datetime of the last Check now
}

export const blankDiscordState = (): DiscordState =>
  ({ members: [], lastCheck: "" });

/** Normalise a Discord handle for matching: lowercase, no @, and the
 *  legacy #1234 discriminator stripped. */
export function normDiscord(s: string | null | undefined): string {
  const t = (s ?? "").trim().toLowerCase().replace(/^@+/, "");
  return (t.split("#")[0] ?? "").trim();
}

export interface DiscordMember {
  id: string;
  username: string;
  globalName: string;
  nick: string;
  bot: boolean;
  joinedAt: string;          // ISO date
}

const botHeaders = (token: string) => ({
  Authorization: "Bot " + token.trim(),
});

interface RawGuildMember {
  user?: { id?: string; username?: string; global_name?: string | null;
    bot?: boolean };
  nick?: string | null;
  joined_at?: string | null;
}

/** Every member of the server, via the bot (paginated by user id). */
export async function fetchGuildMembers(
  token: string, guildId: string,
  progress?: (count: number) => void,
): Promise<DiscordMember[]> {
  const out: DiscordMember[] = [];
  let after = "0";
  for (;;) {
    const batch = await httpJson<RawGuildMember[]>(
      `${DISCORD_API}/guilds/${guildId}/members?limit=1000&after=${after}`,
      { headers: botHeaders(token) });
    if (!Array.isArray(batch)) {
      throw new Error(`Unexpected Discord response: ${JSON.stringify(batch).slice(0, 200)}`);
    }
    for (const m of batch) {
      const u = m.user ?? {};
      out.push({
        id: String(u.id ?? ""),
        username: u.username ?? "",
        globalName: u.global_name ?? "",
        nick: m.nick ?? "",
        bot: Boolean(u.bot),
        joinedAt: (m.joined_at ?? "").slice(0, 10),
      });
    }
    if (progress) {
      try { progress(out.length); } catch { /* feedback never kills a fetch */ }
    }
    if (batch.length < 1000) break;
    after = out[out.length - 1].id;
  }
  return out;
}

/** Remove one member from the server. 204 No Content on success. */
export async function kickGuildMember(
  token: string, guildId: string, userId: string,
): Promise<void> {
  await httpJson(`${DISCORD_API}/guilds/${guildId}/members/${userId}`,
    { headers: botHeaders(token), method: "DELETE" });
}

export const discordDisplay = (m: DiscordMember) =>
  m.nick || m.globalName || m.username || "?";

export type DiscordColor =
  "red" | "green" | "grey" | "yellow" | "bot" | "unknown";

export interface DiscordRow {
  kind: "patron" | "member";
  key?: string;              // patron id when kind === "patron"
  memberId?: string;         // Discord user id when in the server
  color: DiscordColor;
  name: string;
  tier: string;
  discord: string;
  email: string;
  status: string;
  note: string;
}

/** Rows for the Discord tab (V7 discord_rows). Colour meanings:
 *  red     = server member who is (or was) a patron but isn't eligible,
 *  green   = eligible patron who is in the server,
 *  grey    = manually flagged Allowed (mods, staff...),
 *  yellow  = eligible patron not found in the server,
 *  bot     = a bot account (never counted as an intruder),
 *  unknown = in the server but not found in Patreon at all. */
export function discordRows(
  patrons: Patron[],
  tiers: string[],            // tier groups with Discord access
  members: DiscordMember[],
  allowed: string[],          // exempt Discord user ids
  checked: boolean,           // has a Check now ever run?
): DiscordRow[] {
  const allowedSet = new Set(allowed);

  const byHandle = new Map<string, DiscordMember>();
  for (const m of members) {
    for (const h of new Set([normDiscord(m.username),
      normDiscord(m.globalName), normDiscord(m.nick)])) {
      if (h && !byHandle.has(h)) byHandle.set(h, m);
    }
  }
  const byId = new Map(members.map((m) => [m.id, m]));

  const rows: DiscordRow[] = [];
  const matched = new Set<string>();
  for (const p of patrons) {
    if (!isActive(p) || !tiers.includes(p.tier)) continue;
    const handle = normDiscord(p.discord);
    // exact user-id match (from API sync) beats username matching
    let m = p.discordId ? byId.get(p.discordId) : undefined;
    if (!m && handle) m = byHandle.get(handle);
    if (m) {
      matched.add(m.id);
      rows.push({
        kind: "patron", key: p.id, color: "green", memberId: m.id,
        name: p.name, tier: p.tier,
        discord: p.discord || m.username, email: p.email,
        status: "In the server ✓", note: `as ${discordDisplay(m)}`,
      });
    } else {
      const note = !handle && !p.discordId
        ? "no Discord linked in Patreon"
        : !checked ? "run Check now" : "";
      rows.push({
        kind: "patron", key: p.id, color: "yellow",
        name: p.name, tier: p.tier, discord: p.discord, email: p.email,
        status: "Should be in", note,
      });
    }
  }

  const anyPatron = new Map<string, Patron>();
  const idPatron = new Map<string, Patron>();
  for (const p of patrons) {
    const h = normDiscord(p.discord);
    if (h && !anyPatron.has(h)) anyPatron.set(h, p);
    if (p.discordId && !idPatron.has(p.discordId)) idPatron.set(p.discordId, p);
  }
  for (const m of members) {
    if (matched.has(m.id)) continue;
    const p = idPatron.get(m.id)
      ?? anyPatron.get(normDiscord(m.username))
      ?? anyPatron.get(normDiscord(m.globalName))
      ?? anyPatron.get(normDiscord(m.nick));
    let color: DiscordColor;
    let status: string;
    let note = "";
    if (allowedSet.has(m.id)) {
      color = "grey"; status = "Allowed";
      if (m.bot) note = "bot";
    } else if (m.bot) {
      // bots are infrastructure, never "shouldn't be in"
      color = "bot"; status = "Bot";
    } else if (p) {
      color = "red"; status = "Shouldn't be in";
      note = `${p.name} — ${p.status || "status unknown"}`;
    } else {
      // can't judge someone Patreon has never heard of
      color = "unknown"; status = "Not in Patreon";
    }
    rows.push({
      kind: "member", memberId: m.id, color,
      name: discordDisplay(m), tier: "", discord: m.username,
      email: p?.email ?? "", status, note,
    });
  }

  const order: Record<DiscordColor, number> =
    { red: 0, green: 1, grey: 2, yellow: 3, bot: 4, unknown: 5 };
  rows.sort((a, b) => order[a.color] - order[b.color]
    || (a.name.toLowerCase() < b.name.toLowerCase() ? -1
      : a.name.toLowerCase() > b.name.toLowerCase() ? 1 : 0));
  return rows;
}
