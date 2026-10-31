/** Patreon API v2 — ported from V7 ph_patreon_api.py: token refresh
 *  (BOTH tokens rotate — persist immediately), member fetch with
 *  pagination, 401→refresh→retry, 429 Retry-After, the
 *  highest-paid-tier pick, and the annual-cadence pledge yardstick. */
import { HttpError, httpJson } from "./http";
import { tierGroup } from "../logic/core";
import type { CsvPatron } from "../data/csv";

export const PATREON_TOKEN_URL = "https://www.patreon.com/api/oauth2/token";
export const PATREON_API_BASE = "https://www.patreon.com/api/oauth2/v2";
export const PATREON_PORTAL_URL =
  "https://www.patreon.com/portal/registration/register-clients";

const PATREON_STATUS: Record<string, string> = {
  active_patron: "Active patron",
  declined_patron: "Declined patron",
  former_patron: "Former patron",
};

export interface PatreonConfig {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken: string;
  campaignId: string;
  campaignName: string;
  checkHours: number;
  lastSync: string;
  linked: boolean;
}

export const patreonDefaults = (): PatreonConfig => ({
  clientId: "", clientSecret: "", accessToken: "", refreshToken: "",
  campaignId: "", campaignName: "", checkHours: 24, lastSync: "",
  linked: false,
});

/** Swap the refresh token for new tokens. Patreon rotates BOTH —
 *  the caller MUST persist cfg via onChange immediately. */
export async function refreshTokens(
  cfg: PatreonConfig, onChange: (c: PatreonConfig) => void,
): Promise<void> {
  const body = await httpJson<{ access_token: string; refresh_token?: string }>(
    PATREON_TOKEN_URL, {
      form: {
        grant_type: "refresh_token",
        refresh_token: cfg.refreshToken.trim(),
        client_id: cfg.clientId.trim(),
        client_secret: cfg.clientSecret.trim(),
      },
    });
  cfg.accessToken = body.access_token;
  cfg.refreshToken = body.refresh_token ?? cfg.refreshToken;
  onChange({ ...cfg });
}

async function patreonGet<T = Record<string, unknown>>(
  cfg: PatreonConfig, onChange: (c: PatreonConfig) => void, url: string,
): Promise<T> {
  const auth = () =>
    ({ Authorization: "Bearer " + cfg.accessToken.trim() });
  for (let attempt = 0; ; attempt++) {
    try {
      return await httpJson<T>(url, { headers: auth() });
    } catch (e) {
      if (e instanceof HttpError && e.status === 401 && cfg.refreshToken) {
        await refreshTokens(cfg, onChange);   // expired: renew, retry
        return await httpJson<T>(url, { headers: auth() });
      }
      if (e instanceof HttpError && e.status === 429 && attempt < 2) {
        // long pulls can trip the rate limit — honour Retry-After
        const wait = Math.min(e.retryAfter || 15, 60);
        await new Promise((r) => setTimeout(r, wait * 1000));
        continue;
      }
      throw e;
    }
  }
}

interface JsonApiBody {
  data?: Record<string, unknown>[] | Record<string, unknown>;
  included?: Record<string, unknown>[];
  links?: { next?: string };
}

function membersUrl(campaignId: string, pageCount = true): string {
  const params = new URLSearchParams({
    include: "user,currently_entitled_tiers",
    "fields[member]": [
      "full_name", "email", "patron_status", "is_follower",
      "campaign_lifetime_support_cents", "lifetime_support_cents",
      "currently_entitled_amount_cents", "pledge_cadence",
      "pledge_relationship_start", "last_charge_date",
      "last_charge_status", "will_pay_amount_cents",
    ].join(","),
    "fields[tier]": "title,amount_cents",
    "fields[user]": "social_connections",
  });
  if (pageCount) params.set("page[count]", "100");
  return `${PATREON_API_BASE}/campaigns/${campaignId}/members?${params}`;
}

/** Discover the creator's campaign (first one on the account). */
export async function discoverCampaign(
  cfg: PatreonConfig, onChange: (c: PatreonConfig) => void,
): Promise<{ id: string; name: string }> {
  const body = await patreonGet<JsonApiBody>(cfg, onChange,
    `${PATREON_API_BASE}/campaigns?` +
    new URLSearchParams({ "fields[campaign]": "creation_name" }));
  const camps = (body.data as Record<string, unknown>[] | undefined) ?? [];
  if (!camps.length) {
    throw new Error("Patreon returned no campaign for this account — "
      + "are these creator tokens?");
  }
  const c = camps[0];
  const attrs = (c.attributes ?? {}) as { creation_name?: string };
  cfg.campaignId = String(c.id);
  cfg.campaignName = attrs.creation_name ?? "";
  onChange({ ...cfg });
  return { id: cfg.campaignId, name: cfg.campaignName };
}

/** [uid, "YYYY-MM-DD…", type, amount_cents, currency, tier_title,
 *  payment_status] — compact like V7's event store. */
export type PledgeEvent =
  [string, string, string, number, string, string, string];

export async function fetchCampaignMeta(
  cfg: PatreonConfig, onChange: (c: PatreonConfig) => void,
): Promise<{ currency: string; patronCount: number }> {
  const body = await patreonGet<JsonApiBody>(cfg, onChange,
    `${PATREON_API_BASE}/campaigns/${cfg.campaignId}?` +
    new URLSearchParams({ "fields[campaign]": "currency,patron_count" }));
  const a = ((body.data as Record<string, unknown>)?.attributes ?? {}) as
    { currency?: string; patron_count?: number };
  return { currency: a.currency ?? "USD", patronCount: a.patron_count ?? 0 };
}

/** Every member's pledge_history (slow: one page per 100 members).
 *  progress(done, total) after each page. */
export async function fetchPledgeEvents(
  cfg: PatreonConfig,
  onChange: (c: PatreonConfig) => void,
  progress?: (done: number, total: number) => void,
): Promise<PledgeEvent[]> {
  let total = 0;
  try {
    total = (await fetchCampaignMeta(cfg, onChange)).patronCount;
  } catch { /* progress is cosmetic */ }
  const params = new URLSearchParams({
    include: "user,pledge_history",
    "fields[member]": "patron_status",
    "fields[user]": "is_creator",
    "fields[pledge-event]":
      "type,date,amount_cents,currency_code,payment_status,tier_title",
    "page[count]": "100",
  });
  let url = `${PATREON_API_BASE}/campaigns/${cfg.campaignId}/members?${params}`;
  const events: PledgeEvent[] = [];
  let done = 0;
  while (url) {
    const body = await patreonGet<JsonApiBody>(cfg, onChange, url);
    const evAttrs = new Map<string, Record<string, unknown>>();
    for (const inc of body.included ?? []) {
      if (inc.type === "pledge-event") {
        evAttrs.set(String(inc.id),
          (inc.attributes ?? {}) as Record<string, unknown>);
      }
    }
    for (const m of (body.data as Record<string, unknown>[]) ?? []) {
      const rel = (m.relationships ?? {}) as Record<string,
        { data?: { id?: string }[] | { id?: string } }>;
      const uid = String((rel.user?.data as { id?: string })?.id ?? "");
      done++;
      const refs = (rel.pledge_history?.data ?? []) as { id?: string }[];
      for (const ref of Array.isArray(refs) ? refs : []) {
        const a = evAttrs.get(String(ref?.id ?? ""));
        if (!a) continue;
        events.push([
          uid,
          String(a.date ?? "").slice(0, 19).replace("T", " "),
          String(a.type ?? ""),
          (a.amount_cents as number) || 0,
          String(a.currency_code ?? ""),
          String(a.tier_title ?? "").trim(),
          String(a.payment_status ?? ""),
        ]);
      }
    }
    if (progress) {
      try { progress(done, Math.max(total, done)); } catch { /* cosmetic */ }
    }
    url = body.links?.next ?? "";
  }
  return events;
}

/** All campaign posts as [date10, title, is_public, url]. */
export async function fetchPosts(
  cfg: PatreonConfig, onChange: (c: PatreonConfig) => void,
): Promise<[string, string, boolean, string][]> {
  const params = new URLSearchParams({
    "fields[post]": "title,published_at,is_public,url",
    "page[count]": "100",
  });
  let url = `${PATREON_API_BASE}/campaigns/${cfg.campaignId}/posts?${params}`;
  const posts: [string, string, boolean, string][] = [];
  while (url) {
    const body = await patreonGet<JsonApiBody>(cfg, onChange, url);
    for (const p of (body.data as Record<string, unknown>[]) ?? []) {
      const a = (p.attributes ?? {}) as Record<string, unknown>;
      if (a.published_at) {
        posts.push([
          String(a.published_at).slice(0, 10),
          String(a.title ?? "(untitled)").trim(),
          Boolean(a.is_public),
          String(a.url ?? ""),
        ]);
      }
    }
    url = body.links?.next ?? "";
  }
  posts.sort((x, y) => (x[0] < y[0] ? -1 : 1));
  return posts;
}

/** Pull every member of the campaign, shaped exactly like CSV rows so
 *  mergeImport treats both sources identically. Mutates cfg (rotated
 *  tokens, discovered campaign) through onChange — persist there. */
export async function fetchMembers(
  cfg: PatreonConfig,
  onChange: (c: PatreonConfig) => void,
  progress?: (count: number) => void,
): Promise<CsvPatron[]> {
  if (!cfg.campaignId) await discoverCampaign(cfg, onChange);

  const rows: CsvPatron[] = [];
  let url = membersUrl(cfg.campaignId);
  let triedPlain = false;
  while (url) {
    let body: JsonApiBody;
    try {
      body = await patreonGet<JsonApiBody>(cfg, onChange, url);
    } catch (e) {
      if (e instanceof HttpError && e.status === 400 && !triedPlain) {
        // some campaigns reject page[count]; retry with defaults
        triedPlain = true;
        url = membersUrl(cfg.campaignId, false);
        continue;
      }
      throw e;
    }
    const tiers = new Map<string, [string, number]>();
    const users = new Map<string, Record<string, unknown>>();
    for (const inc of body.included ?? []) {
      if (inc.type === "tier") {
        const a = (inc.attributes ?? {}) as { title?: string; amount_cents?: number };
        tiers.set(String(inc.id),
          [(a.title ?? "").trim(), a.amount_cents ?? 0]);
      } else if (inc.type === "user") {
        users.set(String(inc.id),
          (inc.attributes ?? {}) as Record<string, unknown>);
      }
    }
    for (const m of (body.data as Record<string, unknown>[]) ?? []) {
      const a = (m.attributes ?? {}) as Record<string, unknown>;
      const rel = (m.relationships ?? {}) as Record<string,
        { data?: { id?: string }[] | { id?: string } }>;
      const uid = String((rel.user?.data as { id?: string })?.id ?? "");
      let name = String(a.full_name ?? "").trim();
      if (!name && uid) name = `(no name — id ${uid})`;
      if (!name) continue;
      const tierData = (rel.currently_entitled_tiers?.data ?? []) as
        { id?: string }[];
      const tierIds = (Array.isArray(tierData) ? tierData : [])
        .map((t) => String(t?.id ?? ""));
      const entitled = tierIds
        .map((t) => tiers.get(t))
        .filter((t): t is [string, number] => !!t);
      // several tiers at once (paid + free, or two mid-upgrade): the
      // most expensive one is who they are
      const paid = entitled.filter((t) => t[0].toLowerCase() !== "free");
      const pick = paid.length
        ? paid.reduce((a2, b) => (b[1] > a2[1] ? b : a2))
        : (entitled[0] ?? ["", 0] as [string, number]);
      const tier = pick[0];
      const cadence = a.pledge_cadence as number | null;
      const entitledAmt = ((a.currently_entitled_amount_cents as number) || 0) / 100;
      const willPay = ((a.will_pay_amount_cents as number) || 0) / 100;
      // annual payers are charged the (discounted) annual amount — that
      // is their pledge yardstick; monthly = entitled amount
      const pledge = cadence === 12 && willPay > 0 ? willPay : entitledAmt;
      const lifetime = (((a.campaign_lifetime_support_cents as number)
        || (a.lifetime_support_cents as number) || 0)) / 100;
      const free = Boolean(a.is_follower)
        || a.patron_status == null
        || tier.trim().toLowerCase() === "free";
      const sc = (users.get(uid)?.social_connections ?? {}) as
        { discord?: { user_id?: string } };
      rows.push({
        id: `id:${uid}`,
        name,
        email: String(a.email ?? ""),
        tier: free ? "Free" : tierGroup(tier),
        status: free ? "Free member"
          : (PATREON_STATUS[String(a.patron_status)] ?? "?"),
        pays: cadence === 12 ? "Annual" : "Monthly",
        pledge: Math.round(pledge * 100) / 100,
        lifetime: Math.round(lifetime * 100) / 100,
        since: String(a.pledge_relationship_start ?? "").slice(0, 10),
        discordId: String(sc.discord?.user_id ?? ""),
      });
    }
    url = body.links?.next ?? "";
    if (progress) {
      try { progress(rows.length); } catch { /* feedback never kills a sync */ }
    }
  }
  return rows;
}
