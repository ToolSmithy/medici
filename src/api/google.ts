/** Google / YouTube account link (ported from V7 ph_google_api.py):
 *  OAuth via the installed-app loopback flow (the Rust oauth plugin
 *  catches the redirect), full upload history via the YouTube Data
 *  API, monthly estimated revenue via the YouTube Analytics API.
 *  View-only scopes — nothing writable. Creators register their own
 *  OAuth client, same pattern as the Patreon link. Tokens live in the
 *  connections file — treat like passwords. */
import type { SocialPost } from "./social";
import { HttpError, httpJson } from "./http";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const YT_DATA = "https://www.googleapis.com/youtube/v3";
const YT_ANALYTICS = "https://youtubeanalytics.googleapis.com/v2/reports";
export const GOOGLE_CONSOLE_URL =
  "https://console.cloud.google.com/apis/credentials";
// view-only: uploads + analytics (incl. revenue). Nothing writable.
const GOOGLE_SCOPES =
  "https://www.googleapis.com/auth/youtube.readonly "
  + "https://www.googleapis.com/auth/yt-analytics.readonly "
  + "https://www.googleapis.com/auth/yt-analytics-monetary.readonly";

export interface GoogleCfg {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  refreshToken: string;
  channelId: string;
  channelTitle: string;
  linked: boolean;
}

export const googleDefaults = (): GoogleCfg => ({
  clientId: "", clientSecret: "", accessToken: "", refreshToken: "",
  channelId: "", channelTitle: "", linked: false,
});

type OnChange = (cfg: GoogleCfg) => void;

/** Run the consent flow: the Rust-side loopback server catches
 *  Google's redirect, then the code is exchanged for tokens. Returns
 *  the updated cfg (persisted through onChange). Desktop only. */
export async function oauthAuthorize(
  cfg: GoogleCfg, onChange: OnChange, timeoutS = 240,
): Promise<GoogleCfg> {
  const { start, cancel, onUrl } =
    await import("@fabianlars/tauri-plugin-oauth");
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  const port = await start({
    response: "<h2>Medici is connected — you can close this tab and "
      + "head back to the app.</h2>",
  });
  const state = crypto.randomUUID();
  let unlisten: (() => void) | undefined;
  try {
    const caught = await new Promise<URL>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(
        "The browser consent never came back (timed out) — try again.")),
        timeoutS * 1000);
      void onUrl((url) => {
        clearTimeout(timer);
        resolve(new URL(url));
      }).then((un) => { unlisten = un; });
      const auth = new URL(GOOGLE_AUTH_URL);
      auth.search = new URLSearchParams({
        client_id: cfg.clientId.trim(),
        redirect_uri: `http://127.0.0.1:${port}`,
        response_type: "code",
        scope: GOOGLE_SCOPES,
        access_type: "offline",
        prompt: "consent",
        state,
      }).toString();
      void openUrl(auth.toString()).catch(reject);
    });
    const error = caught.searchParams.get("error");
    if (error) throw new Error("Google refused access: " + error);
    const code = caught.searchParams.get("code");
    if (!code) throw new Error("Google sent no code back — try again.");
    if (caught.searchParams.get("state") !== state) {
      throw new Error("OAuth state mismatch — try again.");
    }
    const body = await httpJson<{ access_token: string;
      refresh_token?: string }>(GOOGLE_TOKEN_URL, { form: {
        code,
        client_id: cfg.clientId.trim(),
        client_secret: cfg.clientSecret.trim(),
        redirect_uri: `http://127.0.0.1:${port}`,
        grant_type: "authorization_code",
      } });
    const next = {
      ...cfg,
      accessToken: body.access_token,
      refreshToken: body.refresh_token || cfg.refreshToken,
    };
    onChange(next);
    return next;
  } finally {
    unlisten?.();
    try { await cancel(port); } catch { /* already closed */ }
  }
}

export async function googleRefresh(
  cfg: GoogleCfg, onChange: OnChange,
): Promise<GoogleCfg> {
  const body = await httpJson<{ access_token: string }>(
    GOOGLE_TOKEN_URL, { form: {
      grant_type: "refresh_token",
      refresh_token: cfg.refreshToken.trim(),
      client_id: cfg.clientId.trim(),
      client_secret: cfg.clientSecret.trim(),
    } });
  const next = { ...cfg, accessToken: body.access_token };
  onChange(next);
  return next;
}

/** GET with bearer auth; one 401 → refresh → retry. Mutations to the
 *  cfg travel through onChange, exactly like the Patreon layer. */
async function apiGet<T>(
  cfg: GoogleCfg, onChange: OnChange, url: string,
): Promise<{ body: T; cfg: GoogleCfg }> {
  const call = (c: GoogleCfg) => httpJson<T>(url, {
    headers: { Authorization: "Bearer " + c.accessToken.trim() },
  });
  try {
    return { body: await call(cfg), cfg };
  } catch (e) {
    if (e instanceof HttpError && e.status === 401 && cfg.refreshToken) {
      const fresh = await googleRefresh(cfg, onChange);
      return { body: await call(fresh), cfg: fresh };
    }
    throw e;
  }
}

interface ChannelsBody {
  items?: { id: string; snippet?: { title?: string };
    contentDetails?: { relatedPlaylists?: { uploads?: string } } }[];
}

/** Resolve the linked account's channel (persists id/title through
 *  onChange). Returns the uploads playlist id. */
export async function fetchMyChannel(
  cfg: GoogleCfg, onChange: OnChange,
): Promise<{ playlist: string; cfg: GoogleCfg }> {
  const { body, cfg: c } = await apiGet<ChannelsBody>(cfg, onChange,
    `${YT_DATA}/channels?part=snippet,contentDetails&mine=true`);
  const items = body.items ?? [];
  if (!items.length) {
    throw new Error("That Google account has no YouTube channel.");
  }
  const next = {
    ...c,
    channelId: items[0].id,
    channelTitle: items[0].snippet?.title ?? "",
  };
  onChange(next);
  return {
    playlist: items[0].contentDetails?.relatedPlaylists?.uploads ?? "",
    cfg: next,
  };
}

interface PlaylistBody {
  items?: { snippet?: { title?: string; publishedAt?: string };
    contentDetails?: { videoId?: string; videoPublishedAt?: string } }[];
  nextPageToken?: string;
}

/** [[iso_date, title, video_id]] from the channel's uploads playlist,
 *  newest pages first, stopping once older than `after` (iso date) —
 *  so a 30-day chart never walks the whole archive. */
export async function fetchUploads(
  cfg: GoogleCfg, onChange: OnChange, after?: string,
): Promise<SocialPost[]> {
  const { playlist, cfg: c0 } = await fetchMyChannel(cfg, onChange);
  if (!playlist) return [];
  let c = c0;
  const out: SocialPost[] = [];
  let page = "";
  for (;;) {
    const params = new URLSearchParams({
      part: "snippet,contentDetails", playlistId: playlist,
      maxResults: "50",
    });
    if (page) params.set("pageToken", page);
    const r = await apiGet<PlaylistBody>(c, onChange,
      `${YT_DATA}/playlistItems?${params}`);
    c = r.cfg;
    let older = false;
    for (const it of r.body.items ?? []) {
      const d = (it.contentDetails?.videoPublishedAt
        ?? it.snippet?.publishedAt ?? "").slice(0, 10);
      if (!d) continue;
      if (after && d < after) { older = true; continue; }
      out.push([d, (it.snippet?.title ?? "").trim(),
        it.contentDetails?.videoId ?? ""]);
    }
    page = r.body.nextPageToken ?? "";
    if (older || !page) break;
  }
  out.sort();
  return out;
}

/** {"YYYY-MM": estimated USD revenue}. Needs the monetary scope and a
 *  monetized channel; throws otherwise. */
export async function fetchMonthlyRevenue(
  cfg: GoogleCfg, onChange: OnChange,
  startMonth: string, endMonth: string,
): Promise<Record<string, number>> {
  const params = new URLSearchParams({
    ids: "channel==MINE",
    startDate: startMonth + "-01",
    endDate: endMonth + "-28",
    metrics: "estimatedRevenue",
    dimensions: "month",
    currency: "USD",
  });
  const { body } = await apiGet<{ rows?: [string, number][] }>(
    cfg, onChange, `${YT_ANALYTICS}?${params}`);
  const out: Record<string, number> = {};
  for (const row of body.rows ?? []) {
    const v = Number(row[1] ?? 0);
    if (!Number.isNaN(v)) out[String(row[0]).slice(0, 7)] = v;
  }
  return out;
}
