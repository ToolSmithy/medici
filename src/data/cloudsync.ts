/** Cloud sync of the CONNECTIONS file over api/identity.ts (TSMR
 *  §5c). The decision rule is Cicero's unit-tested one: remote
 *  changes made on another machine win unless this machine's
 *  unsynced edits are newer (last-write-wins), with the
 *  first-contact guardrail — an unlinked profile that has never
 *  synced always PULLS, so signing in brings the Patreon keys DOWN
 *  and can never wipe the cloud copy with an empty one. */
import {
  downloadConnections, identityState, markConnectionsChange,
  notePulled, remoteMeta, uploadConnections,
} from "../api/identity";
import { saveJson } from "./storage";

export type SyncDecision = "pull" | "push" | "none";

export interface SyncSnapshot {
  hasLocal: boolean;       // any linked connection at all
  localDirty: boolean;     // local changed since last successful sync
  localModified: number;   // when local last changed (ms)
  hasRemote: boolean;
  remoteModified: number;  // Drive modifiedTime (ms)
  lastKnownRemote: number; // remote time as of our last sync (0 = never)
}

export function decideSync(s: SyncSnapshot): SyncDecision {
  if (!s.hasRemote) return s.hasLocal ? "push" : "none";
  // FIRST CONTACT GUARDRAIL (Cicero V1.1's hard lesson): a fresh
  // sign-in is born "locally modified"; with nothing linked locally
  // that must mean PULL, never a conflict the empty side wins.
  if (!s.hasLocal && s.lastKnownRemote === 0) return "pull";
  const remoteChanged = s.remoteModified > s.lastKnownRemote;
  if (remoteChanged && !s.localDirty) return "pull";
  if (remoteChanged && s.localDirty) {
    // true conflict: linked/rotated here AND elsewhere since last sync
    return s.remoteModified > s.localModified ? "pull" : "push";
  }
  if (s.localDirty || s.lastKnownRemote === 0) return "push";
  return "none";
}

export interface SyncResult<T> {
  action: SyncDecision;
  data?: T;                // set when action === "pull"
}

/** One full sync pass over the connections object. `hasLocal` is the
 *  caller's notion of "anything linked here". Throws on network/auth
 *  failure — the caller surfaces the state. */
export async function runConnSync<T>(
  local: T, hasLocal: boolean,
  parse: (raw: unknown) => T | null,
): Promise<SyncResult<T>> {
  const st = identityState();
  if (!st) return { action: "none" };

  const remote = await remoteMeta();
  const decision = decideSync({
    hasLocal,
    localDirty: st.localModified > st.lastSyncedLocal,
    localModified: st.localModified,
    hasRemote: remote !== null,
    remoteModified: remote?.modified ?? 0,
    lastKnownRemote: st.lastKnownRemote,
  });

  if (decision === "pull" && remote) {
    const data = parse(await downloadConnections(remote.id));
    if (data === null) {
      // cloud file is garbage — protect it from nothing, push ours
      if (hasLocal) {
        await uploadConnections(local);
        return { action: "push" };
      }
      return { action: "none" };
    }
    // safety net: keep what a pull is about to replace (one slot)
    if (hasLocal) {
      await saveJson("medici-connections-before-pull", local);
    }
    await notePulled(remote);
    return { action: "pull", data };
  }
  if (decision === "push") {
    await uploadConnections(local);
    return { action: "push" };
  }
  return { action: "none" };
}

/** Debounced push after local connection changes (token rotations,
 *  new links): marks dirty at once, syncs after a settle. Failures
 *  stay quiet — the next launch or manual sync retries. */
let pushTimer: ReturnType<typeof setTimeout> | undefined;

/** Drops any pending push — called before an account switch so it
 *  can never fire against the wrong repository. */
export function cancelScheduledSync() {
  clearTimeout(pushTimer);
}

export function scheduleConnSync<T>(
  latest: () => { local: T; hasLocal: boolean },
  parse: (raw: unknown) => T | null,
  onDone: (r: SyncResult<T> | Error) => void,
) {
  if (!identityState()) return;
  void markConnectionsChange();
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => {
    const { local, hasLocal } = latest();
    runConnSync(local, hasLocal, parse)
      .then(onDone).catch((e) => onDone(e as Error));
  }, 2500);
}
