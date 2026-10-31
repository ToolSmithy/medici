/** The in-app updater (Tauri updater plugin, signed artifacts).
 *  DORMANT until a release with a latest.json asset exists on the
 *  GitHub repo — exactly the V7 licence pattern: every check fails
 *  quietly and the app just runs. The browser preview never checks. */
import type { Update } from "@tauri-apps/plugin-updater";

const isTauri = typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in window;

let cached: Promise<Update | null> | null = null;

/** Check once per session (cached); `force` re-checks. Resolves null
 *  when up to date, offline, or the endpoint isn't live yet. */
export function checkForUpdate(force = false): Promise<Update | null> {
  if (!isTauri) return Promise.resolve(null);
  if (!cached || force) {
    cached = (async () => {
      try {
        const { check } = await import("@tauri-apps/plugin-updater");
        return await check();
      } catch {
        return null;
      }
    })();
  }
  return cached;
}

/** Download, install (NSIS passive), then relaunch into the new
 *  version. Progress is 0..1, best-effort. */
export async function installUpdate(
  update: Update, onProgress?: (frac: number) => void,
): Promise<void> {
  let total = 0;
  let got = 0;
  await update.downloadAndInstall((ev) => {
    if (ev.event === "Started") total = ev.data.contentLength ?? 0;
    else if (ev.event === "Progress") {
      got += ev.data.chunkLength;
      if (total && onProgress) onProgress(Math.min(got / total, 1));
    } else if (ev.event === "Finished" && onProgress) onProgress(1);
  });
  const { relaunch } = await import("@tauri-apps/plugin-process");
  await relaunch();
}

export interface Release {
  tag: string;
  notes: string;
  date: string;
  url: string;
}

/** Published releases from GitHub (newest first) — the version
 *  history list. Fails soft to [] (no repo yet / offline). */
export async function fetchReleases(): Promise<Release[]> {
  try {
    const res = await fetch(
      "https://api.github.com/repos/ToolSmithy/medici/releases",
      { headers: { Accept: "application/vnd.github+json" } });
    if (!res.ok) return [];
    const body = (await res.json()) as {
      tag_name: string; body?: string; published_at?: string;
      html_url: string; draft?: boolean; prerelease?: boolean;
    }[];
    return body
      .filter((r) => !r.draft)
      .map((r) => ({
        tag: r.tag_name,
        notes: r.body?.trim() || "(no notes)",
        date: (r.published_at ?? "").slice(0, 10),
        url: r.html_url,
      }));
  } catch {
    return [];
  }
}
