/** Social platform helpers (ported from V7 ph_social_api.py).
 *  Platforms are supported intentionally — YouTube first: resolve a
 *  channel from an ID / @handle / URL and pull its public upload feed
 *  (no API key; YouTube publishes an RSS feed of each channel's ~15
 *  latest videos, so history accumulates fetch by fetch). */
import { HttpError, httpText } from "./http";

export const PLATFORMS = ["YouTube"];

/** [iso_date, title, video_id] */
export type SocialPost = [string, string, string];

export function isYoutube(url: string): boolean {
  const u = (url || "").toLowerCase();
  return u.includes("youtube.com") || u.includes("youtu.be")
    || u.startsWith("@") || /^uc[\w-]{16,}$/.test(u);
}

/** Channel id (UC…) from a raw id, an @handle, or any channel URL
 *  (/channel/…, /@handle, /c/…) — reads the public page if needed. */
export async function youtubeChannelId(ref: string): Promise<string> {
  let r = (ref || "").trim();
  if (/^UC[\w-]{16,}$/.test(r)) return r;
  if (r.startsWith("@")) r = "https://www.youtube.com/" + r;
  const m = /\/channel\/(UC[\w-]{16,})/.exec(r);
  if (m) return m[1];
  if (!r.startsWith("http")) r = "https://" + r;
  const html = await httpText(r);
  // definitive markers first: the loose "channelId" that V7 used now
  // matches OTHER channels embedded in the page (featured/related)
  const found =
    /rel="canonical" href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{16,})"/.exec(html)
    ?? /"browseId":"(UC[\w-]{16,})"/.exec(html)
    ?? /itemprop="identifier" content="(UC[\w-]{16,})"/.exec(html)
    ?? /"channelId":"(UC[\w-]{16,})"/.exec(html)
    ?? /channel_id=(UC[\w-]{16,})/.exec(html);
  if (!found) {
    throw new Error("Couldn't find a YouTube channel there — use the "
      + "channel URL, @handle or channel ID.");
  }
  return found[1];
}

const unescapeXml = (s: string) => s
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/&amp;/g, "&");

/** Parse YouTube's uploads RSS into [[iso_date, title, video_id]] —
 *  regex-based so it runs identically in the webview, the browser
 *  preview and Node (tests). */
export function parseYoutubeFeed(xml: string): SocialPost[] {
  const out: SocialPost[] = [];
  for (const entry of xml.split("<entry>").slice(1)) {
    const t = /<title>([\s\S]*?)<\/title>/.exec(entry);
    const p = /<published>([^<]+)/.exec(entry);
    const v = /<yt:videoId>([^<]+)/.exec(entry);
    if (t && p?.[1]) {
      out.push([p[1].slice(0, 10), unescapeXml(t[1]).trim(),
        (v?.[1] ?? "").trim()]);
    }
  }
  out.sort();
  return out;
}

/** The channel's latest uploads (newest ~15 — all the public feed
 *  offers per fetch). */
export async function fetchYoutubeUploads(ref: string): Promise<SocialPost[]> {
  const cid = await youtubeChannelId(ref);
  let xml: string;
  try {
    xml = await httpText(
      "https://www.youtube.com/feeds/videos.xml?channel_id=" + cid);
  } catch (e) {
    // YouTube's feed server has hours-long outages (404/500 for ALL
    // channels, intermittent since late 2025) — name it honestly
    if (e instanceof HttpError && (e.status === 404 || e.status >= 500)) {
      throw new Error("YouTube's public feed server is down right now "
        + "(it does this for a few hours sometimes) — try again later, "
        + "or link Google below for the reliable full sync.");
    }
    throw e;
  }
  return parseYoutubeFeed(xml);
}

export const youtubeVideoUrl = (videoId: string) =>
  `https://www.youtube.com/watch?v=${videoId}`;
