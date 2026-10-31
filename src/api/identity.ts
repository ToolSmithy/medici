/** "Sign in with Google" — the portable Tool Smithy identity (TSMR
 *  §5c, the Cicero pattern). One Google sign-in, and the account's
 *  CONNECTIONS (Patreon keys + tokens, Discord bot, YouTube link)
 *  follow you between machines via a hidden app-data file in the
 *  USER'S OWN Google Drive. No Tool Smithy server, ever. Medici's
 *  patron data itself stays local — only the keys travel.
 *
 *  The OAuth client is NOT in source (open-source repo): it loads
 *  from `medici-google-client.json` at the app-data ROOT —
 *  {"clientId": "...", "clientSecret": "..."} from the Tool Smithy
 *  cloud project's Desktop-app client (same one Cicero embeds).
 *  DORMANT until that file exists; desktop only (the loopback
 *  redirect needs the Tauri shell). */

import { loadJson, saveJson } from "../data/storage";

export interface GoogleClient { clientId: string; clientSecret: string }

let client: GoogleClient = { clientId: "", clientSecret: "" };

const isTauri = typeof window !== "undefined" &&
  "__TAURI_INTERNALS__" in window;

export const identityConfigured = () => isTauri && client.clientId !== "";

const SCOPES = "openid email https://www.googleapis.com/auth/drive.appdata";
const REMOTE_NAME = "medici-connections.json";

/* ---------- persisted session (per-account medici-identity.json;
 *            identity tokens are per-machine, NEVER uploaded) ----- */

export interface IdentityState {
  refreshToken: string;
  accessToken: string;
  expiresAt: number;        // ms epoch
  email: string;
  remoteFileId: string | null;
  /** Drive modifiedTime (ms) as of our last successful sync. */
  lastKnownRemote: number;
  /** When the local connections last changed / matched the cloud. */
  localModified: number;
  lastSyncedLocal: number;
}

let state: IdentityState | null = null;

async function persist() {
  await saveJson("medici-identity", state);
}

/** Loads the OAuth client (root, shared by all accounts) and the
 *  ACTIVE account's identity session. Call once at boot, after the
 *  account prefix is set. */
export async function initIdentity(): Promise<IdentityState | null> {
  const c = await loadJson<GoogleClient>("medici-google-client",
    { root: true });
  if (c?.clientId) client = c;
  state = await loadJson<IdentityState>("medici-identity");
  return state;
}

export const identityState = () => state;

export async function signOutIdentity() {
  state = null;
  await persist();
}

/** Called on every connections change so sync knows it's dirty. */
export async function markConnectionsChange() {
  if (!state) return;
  state.localModified = Date.now();
  await persist();
}

/* ---------- fetch (Tauri's http plugin: no CORS) ---------- */

async function gfetch(url: string, init?: RequestInit): Promise<Response> {
  const { fetch: tfetch } = await import("@tauri-apps/plugin-http");
  return tfetch(url, { ...init, connectTimeout: 30_000 });
}

/* ---------- OAuth (loopback + PKCE) ---------- */

function b64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function pkcePair() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256",
    new TextEncoder().encode(verifier));
  return { verifier, challenge: b64url(new Uint8Array(digest)) };
}

function decodeJwtEmail(idToken: string): string {
  try {
    const payload = idToken.split(".")[1]
      .replace(/-/g, "+").replace(/_/g, "/");
    return (JSON.parse(atob(payload)).email as string) ?? "";
  } catch {
    return "";
  }
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  id_token?: string;
}

async function tokenRequest(body: Record<string, string>):
  Promise<TokenResponse> {
  const res = await gfetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  if (!res.ok) {
    throw new Error(`Google token request failed (${res.status}): ` +
      await res.text());
  }
  return await res.json() as TokenResponse;
}

/** Forgets the in-memory session WITHOUT touching disk — used when
 *  switching accounts so a stale session can't write into the wrong
 *  account's repository. */
export function resetIdentity() {
  state = null;
}

/** Makes the given (freshly authenticated) session the active one
 *  and persists it into the CURRENT account's repository. */
export async function adoptIdentity(st: IdentityState) {
  state = st;
  await persist();
}

/** Full interactive sign-in: loopback server, system browser,
 *  consent, PKCE code exchange. Returns the session WITHOUT
 *  persisting or activating it — the store decides which account
 *  repository it belongs to (multi-account routing). */
export async function authenticate(): Promise<IdentityState> {
  if (!identityConfigured()) {
    throw new Error("Google sign-in needs the desktop app.");
  }
  const oauth = await import("@fabianlars/tauri-plugin-oauth");
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  const { verifier, challenge } = await pkcePair();

  const port = await oauth.start({
    response: "<html><body style=\"font-family:sans-serif;text-align:center;" +
      "padding-top:120px\">Signed in — you can close this tab and return " +
      "to Medici.</body></html>",
  });
  const redirect = `http://localhost:${port}`;

  try {
    const code = await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Sign-in timed out")), 5 * 60_000);
      void oauth.onUrl((url) => {
        clearTimeout(timer);
        const u = new URL(url);
        const err = u.searchParams.get("error");
        const c = u.searchParams.get("code");
        if (err || !c) reject(new Error(err ?? "No code returned"));
        else resolve(c);
      });
      const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      auth.search = new URLSearchParams({
        client_id: client.clientId,
        redirect_uri: redirect,
        response_type: "code",
        scope: SCOPES,
        access_type: "offline",
        prompt: "consent",
        code_challenge: challenge,
        code_challenge_method: "S256",
      }).toString();
      void openUrl(auth.toString());
    });

    const tok = await tokenRequest({
      code,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      redirect_uri: redirect,
      grant_type: "authorization_code",
      code_verifier: verifier,
    });
    if (!tok.refresh_token) throw new Error("Google returned no refresh token");

    const now = Date.now();
    return {
      refreshToken: tok.refresh_token,
      accessToken: tok.access_token,
      expiresAt: now + (tok.expires_in - 60) * 1000,
      email: tok.id_token ? decodeJwtEmail(tok.id_token) : "",
      remoteFileId: null,
      lastKnownRemote: 0,
      localModified: now,
      lastSyncedLocal: 0,
    };
  } finally {
    await oauth.cancel(port).catch(() => {});
  }
}

/** A valid access token, refreshing (and persisting) when expired.
 *  Throws "auth-dead" when the refresh token has been revoked. */
async function ensureToken(): Promise<string> {
  if (!state) throw new Error("Not signed in");
  if (Date.now() < state.expiresAt) return state.accessToken;
  try {
    const tok = await tokenRequest({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: state.refreshToken,
      grant_type: "refresh_token",
    });
    state.accessToken = tok.access_token;
    state.expiresAt = Date.now() + (tok.expires_in - 60) * 1000;
    if (tok.refresh_token) state.refreshToken = tok.refresh_token;
    await persist();                 // rotated tokens persist IMMEDIATELY
    return state.accessToken;
  } catch (e) {
    if (String(e).includes("invalid_grant")) {
      await signOutIdentity();       // auth dead: fresh sign-in next time
      throw new Error("auth-dead");
    }
    throw e;
  }
}

/* ---------- Drive app-data file ops ---------- */

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";

async function driveJson<T>(url: string, init?: RequestInit): Promise<T> {
  const token = await ensureToken();
  const res = await gfetch(url, {
    ...init,
    headers: {
      ...init?.headers,
      Authorization: `Bearer ${token}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Drive request failed (${res.status}): ` +
      await res.text());
  }
  return await res.json() as T;
}

export interface RemoteMeta { id: string; modified: number }

/** The cloud connections file's id + modifiedTime, or null when the
 *  account has never synced. Caches the file id in state. */
export async function remoteMeta(): Promise<RemoteMeta | null> {
  const q = encodeURIComponent(`name='${REMOTE_NAME}'`);
  const data = await driveJson<{
    files: { id: string; modifiedTime: string }[];
  }>(`${API}/files?spaces=appDataFolder&q=${q}` +
     `&fields=files(id,modifiedTime)`);
  const f = data.files[0];
  if (!f) return null;
  if (state) { state.remoteFileId = f.id; await persist(); }
  return { id: f.id, modified: Date.parse(f.modifiedTime) };
}

export async function downloadConnections(id: string): Promise<unknown> {
  return driveJson<unknown>(`${API}/files/${id}?alt=media`);
}

/** Uploads the connections, creating the file on first push. Returns
 *  the new remote modifiedTime and records it in state. */
export async function uploadConnections(conns: unknown): Promise<RemoteMeta> {
  const body = JSON.stringify(conns, null, 2);
  let meta: { id: string; modifiedTime: string };
  if (state?.remoteFileId) {
    meta = await driveJson(
      `${UPLOAD}/files/${state.remoteFileId}?uploadType=media` +
      `&fields=id,modifiedTime`,
      { method: "PATCH",
        headers: { "Content-Type": "application/json" }, body });
  } else {
    const boundary = "medici" + Math.random().toString(36).slice(2);
    const multipart =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
      JSON.stringify({ name: REMOTE_NAME, parents: ["appDataFolder"] }) +
      `\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n` +
      body + `\r\n--${boundary}--`;
    meta = await driveJson(
      `${UPLOAD}/files?uploadType=multipart&fields=id,modifiedTime`,
      { method: "POST",
        headers: {
          "Content-Type": `multipart/related; boundary=${boundary}`,
        },
        body: multipart });
  }
  const remote = { id: meta.id, modified: Date.parse(meta.modifiedTime) };
  if (state) {
    state.remoteFileId = remote.id;
    state.lastKnownRemote = remote.modified;
    state.lastSyncedLocal = state.localModified;
    await persist();
  }
  return remote;
}

/** Records that the local copy now matches the given remote version
 *  (called after a pull). */
export async function notePulled(remote: RemoteMeta) {
  if (!state) return;
  state.remoteFileId = remote.id;
  state.lastKnownRemote = remote.modified;
  state.localModified = Date.now();
  state.lastSyncedLocal = state.localModified;
  await persist();
}
