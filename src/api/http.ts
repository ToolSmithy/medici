/** HTTP for API calls: Tauri's Rust-side fetch in the desktop app
 *  (no CORS, scoped by capabilities), window.fetch in the browser —
 *  where cross-origin APIs like Patreon's will refuse; callers show
 *  a friendly "needs the desktop app" message then. */

const isTauri = typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in window;

export const canCallApis = isTauri;

async function pickFetch(): Promise<typeof fetch> {
  if (isTauri) {
    const { fetch: tauriFetch } = await import("@tauri-apps/plugin-http");
    return tauriFetch as unknown as typeof fetch;
  }
  // browser preview AND Node (tests) share the global fetch
  return globalThis.fetch.bind(globalThis);
}

export class HttpError extends Error {
  status: number;
  retryAfter: number;
  constructor(status: number, body: string, retryAfter = 0) {
    super(`HTTP ${status}: ${body.slice(0, 300)}`);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

export async function httpJson<T = unknown>(
  url: string,
  opts: { headers?: Record<string, string>; form?: Record<string, string>;
    method?: string } = {},
): Promise<T> {
  const f = await pickFetch();
  const res = await f(url, {
    method: opts.method ?? (opts.form ? "POST" : "GET"),
    headers: {
      "User-Agent": "Medici (local desktop tool)",
      ...(opts.form
        ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
      ...opts.headers,
    },
    body: opts.form
      ? new URLSearchParams(opts.form).toString() : undefined,
  });
  if (!res.ok) {
    const retryAfter = Number(res.headers.get("Retry-After") ?? 0) || 0;
    throw new HttpError(res.status, await res.text(), retryAfter);
  }
  const text = await res.text();        // 204 No Content has no body
  return (text ? JSON.parse(text) : undefined) as T;
}

/** Plain-text GET (HTML pages, RSS feeds). */
export async function httpText(url: string): Promise<string> {
  const f = await pickFetch();
  const res = await f(url, {
    headers: { "User-Agent": "Mozilla/5.0 (Medici desktop app)" },
  });
  if (!res.ok) throw new HttpError(res.status, await res.text());
  return res.text();
}
