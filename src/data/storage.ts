/** Persistence backend: Tauri's file system in the desktop app
 *  (%APPDATA%\com.toolsmithy.medici\, atomic tmp+rename writes), with
 *  a localStorage fallback so the browser preview — and a future web
 *  target — keep working on the same code.
 *
 *  MULTI-ACCOUNT (V7 model): the default account lives at the root;
 *  extra accounts under accounts/<id>/ — each a full repo (data,
 *  settings, connections, analytics, discord). The registry
 *  (medici-accounts.json) always lives at the ROOT. */

const isTauri = typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in window;

export const storageKind = isTauri ? "file" : "browser";

/** "" for the default account, "accounts/<id>/" for extras. Set once
 *  at boot, BEFORE any other load. */
let accountPrefix = "";
export const setAccountPrefix = (p: string) => { accountPrefix = p; };
export const getAccountPrefix = () => accountPrefix;

async function tauriPath(rel: string) {
  const { appDataDir, join } = await import("@tauri-apps/api/path");
  const fs = await import("@tauri-apps/plugin-fs");
  const dir = await appDataDir();
  const path = await join(dir, ...rel.split("/"));
  const parent = path.slice(0, path.length - path.split(/[\\/]/).pop()!.length);
  await fs.mkdir(parent, { recursive: true });   // idempotent
  return { fs, path, dir };
}

/** prefixed name WITHOUT extension — the localStorage key keeps the
 *  original `medici:<name>` format so existing data stays readable */
const relName = (name: string, root?: boolean) =>
  (root ? "" : accountPrefix) + name;

export async function loadJson<T>(
  name: string, opts: { root?: boolean } = {},
): Promise<T | null> {
  const rel = relName(name, opts.root);
  try {
    if (isTauri) {
      const { fs, path } = await tauriPath(rel + ".json");
      if (!(await fs.exists(path))) return null;
      return JSON.parse(await fs.readTextFile(path)) as T;
    }
    const text = localStorage.getItem(`medici:${rel}`);
    return text ? (JSON.parse(text) as T) : null;
  } catch (e) {
    console.error(`loadJson(${rel}) failed`, e);
    return null;
  }
}

export async function saveJson(
  name: string, value: unknown, opts: { root?: boolean } = {},
): Promise<void> {
  const rel = relName(name, opts.root);
  const text = JSON.stringify(value, null, 1);
  try {
    if (isTauri) {
      // atomic-ish: write a temp file, rename over the real one
      const { fs, path } = await tauriPath(rel + ".json");
      const tmp = `${path}.tmp`;
      await fs.writeTextFile(tmp, text);
      await fs.rename(tmp, path);
      return;
    }
    localStorage.setItem(`medici:${rel}`, text);
  } catch (e) {
    console.error(`saveJson(${rel}) failed`, e);
  }
}

const KEEP_BACKUPS = 14;

/** One dated backup of the main data file per day, oldest pruned —
 *  the V7 data\backups\ safety net. Desktop only; never throws. */
export async function saveDailyBackup(value: unknown): Promise<void> {
  if (!isTauri) return;
  try {
    const today = new Date().toISOString().slice(0, 10);
    const rel = `${accountPrefix}backups/medici-data-${today}.json`;
    const { fs, path } = await tauriPath(rel);
    if (await fs.exists(path)) return;        // one per day
    await fs.writeTextFile(path, JSON.stringify(value));
    // prune beyond the newest KEEP_BACKUPS
    const dirPath = path.slice(0, path.length - path.split(/[\\/]/).pop()!.length);
    const entries = await fs.readDir(dirPath);
    const old = entries
      .map((e) => e.name)
      .filter((n) => /^medici-data-\d{4}-\d{2}-\d{2}\.json$/.test(n))
      .sort()
      .slice(0, -KEEP_BACKUPS);
    const { join } = await import("@tauri-apps/api/path");
    for (const n of old) {
      await fs.remove(await join(dirPath, n));
    }
  } catch (e) {
    console.error("saveDailyBackup failed", e);
  }
}

/* ---- account registry (always at the root) ---- */

export interface AccountEntry {
  id: string;
  name: string;
  /** the Google identity this repository belongs to ("" = none) */
  email?: string;
}
export interface AccountRegistry {
  active: string;            // "" = default account
  accounts: AccountEntry[];  // always includes {id: "", name: ...}
}

export const defaultRegistry = (): AccountRegistry =>
  ({ active: "", accounts: [{ id: "", name: "Main" }] });

export async function loadRegistry(): Promise<AccountRegistry> {
  const r = await loadJson<AccountRegistry>("medici-accounts",
    { root: true });
  if (!r?.accounts?.length) return defaultRegistry();
  if (!r.accounts.some((a) => a.id === "")) {
    r.accounts.unshift({ id: "", name: "Main" });
  }
  return r;
}

export const saveRegistry = (r: AccountRegistry) =>
  saveJson("medici-accounts", r, { root: true });
