/** The popup family: delivery cleanup, version history, welcome,
 *  Patreon link, account switcher. All on the shared Modal. */
import {
  BadgeCheck, Check, ClipboardCopy, Download, ExternalLink, FileUp,
  Plus, UserRound,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { Update } from "@tauri-apps/plugin-updater";
import { computeLedger } from "../logic/core";
import {
  checkForUpdate, fetchReleases, installUpdate, type Release,
} from "../lib/updater";
import { useStore } from "../mock/store";
import { APP_VERSION } from "../version";
import { Logo } from "./Logo";
import { Modal } from "./Modal";
import { useToast } from "./toast";
import { Checkbox } from "./ui";

/* ---------- delivery cleanup ---------- */

export function CleanupModal({ onClose }: { onClose: () => void }) {
  const { patrons, rewards, deliveries, trimDeliveries } = useStore();
  const over = useMemo(
    () => computeLedger(patrons, rewards, deliveries,
      { includeFormer: true }).filter((l) => l.delivered > l.due),
    [patrons, rewards, deliveries]);
  const [ticked, setTicked] = useState<Set<string>>(
    () => new Set(over.map((l) => l.key)));
  const toast = useToast();

  return (
    <Modal title="Clean up over-deliveries" onClose={onClose} width="w-[600px]"
      footer={
        <>
          <button
            onClick={() => {
              trimDeliveries(over
                .filter((l) => ticked.has(l.key))
                .map((l) => ({ key: l.key, excess: l.delivered - l.due })));
              toast(`Removed excess from ${ticked.size} row(s) — Ctrl+Z undoes the lot.`);
              onClose();
            }}
            disabled={!ticked.size}
            className="rounded-lg bg-warn px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:brightness-110 disabled:opacity-40"
          >
            Remove excess from ticked
          </button>
          <div className="flex-1" />
          <button onClick={onClose}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell">
            Cancel
          </button>
        </>
      }>
      <div className="px-5 py-4">
        {over.length === 0 ? (
          <div className="py-6 text-center text-[13px] text-ink-muted">
            Nothing to clean — no recorded deliveries exceed what the
            rules say is owed.
          </div>
        ) : (
          <>
            <p className="mb-3 text-[12.5px] leading-relaxed text-ink-muted">
              {over.length} row(s) have more recorded deliveries than was
              ever owed — usually leftovers from a bulk "Deliver ALL".
              Ticked rows lose their <b className="text-ink">excess</b>{" "}
              records only; earned deliveries stay. Untick anyone you
              really did gift.
            </p>
            <div className="space-y-1.5">
              {over.map((l) => {
                const p = patrons.find((x) => x.id === l.patronId)!;
                const r = rewards.find((x) => x.id === l.rewardId);
                return (
                  <label key={l.key}
                    className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-[12.5px] hover:bg-shell">
                    <Checkbox label="" on={ticked.has(l.key)}
                      onChange={(v) => setTicked((old) => {
                        const next = new Set(old);
                        if (v) next.add(l.key); else next.delete(l.key);
                        return next;
                      })} />
                    <span className="font-medium">{p.name}</span>
                    <span className="text-ink-muted">— {r?.name}:</span>
                    <span className="tabular-nums">
                      {l.delivered} recorded, {l.due} owed
                    </span>
                    <span className="font-semibold text-warn">
                      (remove {l.delivered - l.due})
                    </span>
                  </label>
                );
              })}
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}

/* ---------- version history & updates ---------- */

const CURRENT_TAG = APP_VERSION;

export function VersionsModal({ onClose }: { onClose: () => void }) {
  const [sel, setSel] = useState(0);
  const [releases, setReleases] = useState<Release[] | null>(null);
  const [update, setUpdate] = useState<Update | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const toast = useToast();

  useEffect(() => {
    void fetchReleases().then(setReleases);
    void checkForUpdate().then(setUpdate);
  }, []);

  const rows: Release[] = [
    { tag: CURRENT_TAG, date: "", url: "",
      notes: "— you are here —\nThe Tauri rebuild: every screen ported "
        + "from V7 with the logic parity-tested against it." },
    ...(releases ?? []),
  ];
  const current = sel === 0;

  const install = async () => {
    if (!update) return;
    setProgress(0);
    try {
      await installUpdate(update, setProgress);
    } catch (e) {
      setProgress(null);
      toast(e instanceof Error ? e.message : "Update failed.");
    }
  };

  return (
    <Modal title="Version history" onClose={onClose} width="w-[640px]"
      footer={
        <>
          {update && (
            <button
              onClick={install}
              disabled={progress !== null}
              className="rounded-lg bg-accent px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-60"
            >
              <span className="flex items-center gap-1.5">
                <Download size={13} />
                {progress !== null
                  ? `Updating… ${Math.round(progress * 100)}%`
                  : `Update to ${update.version} & restart`}
              </span>
            </button>
          )}
          {!current && rows[sel]?.url && (
            <button
              onClick={() => window.open(rows[sel].url, "_blank")}
              className="rounded-lg bg-warn px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:brightness-110"
            >
              <span className="flex items-center gap-1.5">
                <ExternalLink size={13} /> Open this release…
              </span>
            </button>
          )}
          <div className="flex-1" />
          <button onClick={onClose}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell">
            Close
          </button>
        </>
      }>
      <div className="flex gap-0 px-5 py-4">
        <div className="w-40 shrink-0 space-y-1">
          {rows.map((r, i) => (
            <button key={r.tag}
              onClick={() => setSel(i)}
              className={
                "flex w-full items-center gap-1.5 rounded-lg px-3 py-2 text-left text-[13px] transition-colors " +
                (sel === i ? "bg-accent-soft font-semibold text-accent" : "hover:bg-shell")
              }>
              {r.tag}
              {i === 0 && <BadgeCheck size={13} className="text-ok" />}
            </button>
          ))}
          {releases === null && (
            <div className="px-3 py-2 text-[11.5px] text-ink-muted">loading…</div>
          )}
        </div>
        <pre className="ml-3 min-h-44 flex-1 whitespace-pre-wrap rounded-lg border border-line bg-shell px-3.5 py-2.5 font-sans text-[12.5px] leading-relaxed">
          {rows[sel]?.notes}
          {!current && rows[sel]?.date && `\n\nPublished ${rows[sel].date}`}
        </pre>
      </div>
      <p className="px-5 pb-3 text-[11.5px] text-ink-muted">
        {update
          ? `Medici ${update.version} is out — updating is signed, takes seconds, and never touches your data.`
          : releases?.length
            ? "You're up to date. Older releases install from their GitHub page — your data isn't touched."
            : "Release history appears here once Medici V8 is published on GitHub."}
      </p>
    </Modal>
  );
}

/* ---------- welcome ---------- */

export function WelcomeModal({ onClose, onLink, onImport }: {
  onClose: () => void; onLink: () => void; onImport: () => void;
}) {
  return (
    <Modal title="Welcome to Medici" onClose={onClose} width="w-[470px]">
      <div className="flex flex-col items-center px-8 pb-7 pt-5 text-center">
        <Logo size={64} />
        <div className="mt-3 text-[22px] font-extrabold tracking-tight">Medici</div>
        <div className="text-[12.5px] italic text-ink-muted">
          Patron Master — a free tool for creators
        </div>
        <p className="mt-4 text-[13px] leading-relaxed text-ink-muted">
          Track your patrons, see who's owed what, build credit scrolls,
          plan events, cross-check Discord, and get real analytics.
          Everything lives on <b className="text-ink">this computer</b> —
          your data and API keys never leave your control.
        </p>
        <div className="mt-5 flex w-full flex-col gap-2">
          <button
            onClick={() => { onClose(); onLink(); }}
            className="rounded-lg bg-accent py-2.5 text-[13.5px] font-bold text-white hover:bg-accent-dark"
          >
            Link your Patreon campaign…
          </button>
          <button
            onClick={onImport}
            className="flex items-center justify-center gap-2 rounded-lg border border-line py-2 text-[13px] font-medium hover:bg-shell"
          >
            <FileUp size={14} /> Import a members CSV…
          </button>
          <button
            onClick={onClose}
            className="rounded-lg py-2 text-[13px] font-medium text-ink-muted hover:bg-shell"
          >
            Start using Medici →
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ---------- Patreon link ---------- */

function CopyChip({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard?.writeText(value);
        setDone(true);
        setTimeout(() => setDone(false), 1100);
      }}
      className="inline-flex items-center gap-1.5 rounded-md border border-line bg-shell px-2 py-0.5 font-mono text-[12px] hover:border-ink-muted/50"
      title="Click to copy"
    >
      {value}
      {done ? <Check size={11} className="text-ok" /> : <ClipboardCopy size={11} className="text-ink-muted" />}
    </button>
  );
}

export function PatreonLinkModal({ onClose, onImport }: {
  onClose: () => void; onImport: () => void;
}) {
  const {
    patreon, linkPatreon, unlinkPatreon, syncPatreon, syncing,
    analytics, historySyncing, downloadHistory,
  } = useStore();
  const toast = useToast();
  const [fields, setFields] = useState({
    clientId: patreon.clientId,
    clientSecret: patreon.clientSecret,
    accessToken: patreon.accessToken,
    refreshToken: patreon.refreshToken,
  });
  const [busy, setBusy] = useState(false);
  const canApi = "__TAURI_INTERNALS__" in window;

  const connect = async () => {
    if (!canApi) {
      toast("Connecting to Patreon needs the desktop app (browser preview can't reach the API).");
      return;
    }
    if (Object.values(fields).some((v) => !v.trim())) {
      toast("Fill all four values from the Patreon portal first.");
      return;
    }
    setBusy(true);
    try {
      const name = await linkPatreon(fields);
      toast(`Linked to '${name}' ✓ — syncing members…`);
      const s = await syncPatreon(true);
      toast(`Synced ${s.total.toLocaleString()} members (${s.added} new).`);
      onClose();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Linking failed.");
    } finally {
      setBusy(false);
    }
  };

  const { settings, setSettings } = useStore();
  return (
    <Modal title="Link to Patreon" onClose={onClose} width="w-[620px]"
      footer={
        <>
          <button
            onClick={connect}
            disabled={busy}
            className="rounded-lg bg-accent px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-accent-dark disabled:opacity-50"
          >
            {busy
              ? (syncing !== null
                ? `Syncing… ${syncing.toLocaleString()} members`
                : "Connecting…")
              : "Save & connect"}
          </button>
          <button
            onClick={onImport}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell"
          >
            Import CSV instead…
          </button>
          <div className="flex-1" />
          <label className="flex items-center gap-1.5 text-[12px] text-ink-muted">
            Consider data fresh for
            <select value={String(settings.freshHours)}
              onChange={(e) => setSettings({ freshHours: Number(e.target.value) })}
              className="rounded-md border border-line bg-card px-1.5 py-1 text-[12px] text-ink outline-none">
              {[["6", "6 hours"], ["24", "1 day"], ["72", "3 days"],
                ["168", "1 week"]].map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
        </>
      }>
      <div className="space-y-3.5 px-5 py-4 text-[13px]">
        {patreon.linked && (
          <div className="flex items-center gap-3 rounded-lg border border-ok/30 bg-ok/5 px-3 py-2.5">
            <Check size={15} className="text-ok" strokeWidth={3} />
            <div className="flex-1 text-[12.5px]">
              Linked to <b>{patreon.campaignName || patreon.campaignId}</b>
              {patreon.lastSync &&
                ` · last sync ${new Date(patreon.lastSync).toLocaleString()}`}
            </div>
            <button
              onClick={async () => {
                try {
                  const s = await syncPatreon(true);
                  toast(`Synced ${s.total.toLocaleString()} members (${s.added} new).`);
                } catch (e) {
                  toast(e instanceof Error ? e.message : "Sync failed.");
                }
              }}
              disabled={syncing !== null}
              className="rounded-lg bg-ok px-2.5 py-1 text-[12px] font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              {syncing !== null
                ? `Syncing… ${syncing.toLocaleString()}` : "Sync now"}
            </button>
            <button
              onClick={() => { unlinkPatreon(); toast("Unlinked — tokens forgotten."); }}
              className="rounded-lg border border-line px-2.5 py-1 text-[12px] font-medium text-ink-muted hover:bg-shell"
            >
              Unlink
            </button>
          </div>
        )}
        {patreon.linked && (
          <div className="flex items-center gap-3 rounded-lg border border-line bg-shell/50 px-3 py-2.5">
            <div className="flex-1 text-[12.5px]">
              <b>Payment history</b> — powers the Activity &amp; Revenue
              charts and "honour highest tier held".
              <span className="text-ink-muted">
                {analytics.events.length
                  ? ` ${analytics.events.length.toLocaleString()} events · downloaded ${new Date(analytics.downloadedAt).toLocaleDateString()}`
                  : " Not downloaded yet (takes a few minutes)."}
              </span>
            </div>
            <button
              onClick={async () => {
                try {
                  const n = await downloadHistory();
                  toast(`Payment history downloaded — ${n.toLocaleString()} events.`);
                } catch (e) {
                  toast(e instanceof Error ? e.message : "Download failed.");
                }
              }}
              disabled={historySyncing !== null}
              className="rounded-lg border border-line bg-card px-2.5 py-1 text-[12px] font-semibold hover:bg-shell disabled:opacity-50"
            >
              {historySyncing !== null
                ? (historySyncing.total
                  ? `Fetching… ${historySyncing.done.toLocaleString()}/${historySyncing.total.toLocaleString()}`
                  : "Starting…")
                : analytics.events.length ? "Re-download" : "Download history"}
            </button>
          </div>
        )}
        <p className="text-ink-muted">
          One-time setup (about 5 minutes) — works for any creator:
        </p>
        <div>
          <b>1.</b> Open the Patreon developer portal and log in with the{" "}
          <b>CREATOR</b> account.
          <a href="https://www.patreon.com/portal/registration/register-clients"
            target="_blank" rel="noreferrer"
            className="ml-2 inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-accent-dark">
            Open the portal <ExternalLink size={11} />
          </a>
        </div>
        <div className="space-y-1.5">
          <div><b>2.</b> Click "Create Client" and fill the required fields:</div>
          <div className="ml-4 space-y-1 text-[12.5px]">
            <div>App Name: <CopyChip value="Medici" /></div>
            <div>Description: <CopyChip value="Patron management with the free Medici desktop app" /></div>
            <div>App Category: <span className="text-ink-muted">any works</span> · API Version: <b>2</b></div>
            <div>Redirect URIs: <CopyChip value="http://localhost" /></div>
          </div>
        </div>
        <div>
          <b>3.</b> Save it, expand the new client, and copy its four
          values below — they're stored encrypted on this computer and
          never sent anywhere except Patreon itself.
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          {([
            ["Client ID", "clientId"],
            ["Client Secret", "clientSecret"],
            ["Creator's Access Token", "accessToken"],
            ["Creator's Refresh Token", "refreshToken"],
          ] as const).map(([label, key]) => (
            <label key={key} className="block">
              <div className="mb-1 text-[11.5px] font-medium text-ink-muted">{label}</div>
              <input
                type={key === "clientId" ? "text" : "password"}
                value={fields[key]}
                onChange={(e) =>
                  setFields((f) => ({ ...f, [key]: e.target.value }))}
                className="w-full rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px] outline-none focus:ring-2 focus:ring-accent/30"
              />
            </label>
          ))}
        </div>
      </div>
    </Modal>
  );
}

/* ---------- account switcher ---------- */

export function AccountMenu({ onClose }: { onClose: () => void }) {
  const {
    accounts, activeAccount, addAccount, switchAccount, patreon,
    identityEmail, identityReady, connSyncStatus, connSyncError,
    signInAccount, signOutAccount, syncConnections,
  } = useStore();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  const labelOf = (a: { id: string; name: string }) =>
    a.id === activeAccount && patreon.campaignName
      ? patreon.campaignName : a.name;

  const signIn = async () => {
    setSigningIn(true);
    const email = await signInAccount();
    setSigningIn(false);
    if (email) toast(`Signed in as ${email} — your links sync now.`);
    else toast(connSyncError ?? "Sign-in didn't complete.");
  };

  return (
    <div className="animate-fade-in absolute inset-0 z-50" onMouseDown={onClose}>
      <div
        className="animate-modal-in absolute right-4 top-12 w-72 rounded-xl border border-line bg-card p-1.5 shadow-2xl"
        onMouseDown={(e) => e.stopPropagation()}
      >
        {accounts.map((a) => (
          <button key={a.id}
            onClick={() => {
              if (a.id !== activeAccount) {
                toast(`Switching to ${labelOf(a)}…`);
                void switchAccount(a.id);
              }
            }}
            className={
              "flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] transition-colors " +
              (a.id === activeAccount ? "bg-accent-soft font-semibold text-accent" : "hover:bg-shell")
            }>
            <span className={
              "grid size-7 place-items-center rounded-full text-[12px] font-bold text-white " +
              (a.id === activeAccount ? "bg-accent" : "bg-ink-muted")
            }>
              {labelOf(a)[0]?.toUpperCase() ?? "?"}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate">{labelOf(a)}</span>
              {a.email && (
                <span className="block truncate text-[10.5px] font-normal text-ink-muted">
                  {a.email}
                </span>
              )}
            </span>
            {a.id === activeAccount && <Check size={14} />}
          </button>
        ))}
        <div className="my-1 h-px bg-line" />
        {identityReady && (identityEmail ? (
          <div className="mb-1 rounded-lg bg-shell px-3 py-2 text-[12px]">
            <div className="flex items-center gap-1.5">
              <span className="min-w-0 flex-1 truncate font-medium">{identityEmail}</span>
              <span className={"text-[10.5px] font-semibold "
                + (connSyncStatus === "error" ? "text-accent"
                  : connSyncStatus === "syncing" ? "text-warn" : "text-ok")}>
                {connSyncStatus === "syncing" ? "syncing…"
                  : connSyncStatus === "error" ? "sync problem" : "links synced ✓"}
              </span>
            </div>
            {connSyncStatus === "error" && connSyncError && (
              <div className="mt-0.5 truncate text-[10.5px] text-accent"
                title={connSyncError}>{connSyncError}</div>
            )}
            <div className="mt-1.5 flex gap-1.5">
              <button
                onClick={() => void syncConnections()}
                disabled={connSyncStatus === "syncing"}
                className="rounded-md border border-line px-2 py-0.5 text-[11px] font-medium hover:bg-card disabled:opacity-50">
                Sync now
              </button>
              <button
                onClick={() => {
                  void signOutAccount();
                  toast("Signed out on this computer — the cloud copy stays.");
                }}
                className="rounded-md border border-line px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-card">
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <button
            onClick={() => void signIn()}
            disabled={signingIn}
            className="mb-1 flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] hover:bg-shell disabled:opacity-50"
          >
            <span className="grid size-7 place-items-center rounded-full border border-line text-[13px] font-bold">G</span>
            <span className="min-w-0 flex-1">
              <span className="block">{signingIn ? "Waiting for the browser…" : "Sign in with Google"}</span>
              <span className="block text-[10.5px] text-ink-muted">
                your Patreon link follows you between computers
              </span>
            </span>
          </button>
        ))}
        {identityReady && identityEmail && (
          <button
            onClick={() => void signIn()}
            disabled={signingIn}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-ink-muted hover:bg-shell disabled:opacity-50"
          >
            <span className="grid size-7 place-items-center rounded-full border border-dashed border-ink-muted/50 text-[12px] font-bold">G</span>
            Add another Google account…
          </button>
        )}
        {adding ? (
          <div className="flex items-center gap-1.5 px-2 py-1.5">
            <input autoFocus value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newName.trim()) {
                  void addAccount(newName.trim());
                }
                if (e.key === "Escape") setAdding(false);
              }}
              placeholder="Account name…"
              className="min-w-0 flex-1 rounded-lg border border-line bg-shell px-2.5 py-1.5 text-[12.5px] outline-none focus:ring-2 focus:ring-accent/30" />
            <button
              onClick={() => newName.trim() && void addAccount(newName.trim())}
              className="rounded-lg bg-accent px-2.5 py-1.5 text-[12px] font-semibold text-white hover:bg-accent-dark">
              Add
            </button>
          </div>
        ) : (
          <button
            onClick={() => setAdding(true)}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-ink-muted hover:bg-shell"
          >
            <span className="grid size-7 place-items-center rounded-full border border-dashed border-ink-muted/50">
              <Plus size={13} />
            </span>
            Add another account…
          </button>
        )}
        <div className="px-3 py-1.5 text-[11px] leading-snug text-ink-muted">
          <UserRound size={11} className="mr-1 inline" />
          Each account is a clean slate — its own patrons, sign-ins,
          history and backups.
        </div>
      </div>
    </div>
  );
}

/* ---------- undo history (V7 history popup) ---------- */

export function HistoryModal({ onClose }: { onClose: () => void }) {
  const { undoHistory, undoSteps, lastAction } = useStore();
  const [entries] = useState(undoHistory);   // snapshot at open
  const toast = useToast();
  return (
    <Modal title="Undo history" onClose={onClose} width="w-[480px]"
      footer={
        <>
          <div className="flex-1" />
          <button onClick={onClose}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell">
            Close
          </button>
        </>
      }>
      <div className="px-5 py-4">
        <p className="mb-3 text-[12.5px] text-ink-muted">
          Most recent first. Undoing rewinds everything above the step
          you pick — redo brings it back.
        </p>
        <div className="max-h-80 space-y-1 overflow-y-auto">
          {entries.length === 0 && (
            <div className="py-6 text-center text-[12.5px] text-ink-muted">
              Nothing to undo yet — the history fills as you work.
            </div>
          )}
          {entries.map((desc, i) => (
            <button key={i}
              onClick={() => {
                undoSteps(i + 1);
                toast(`Rewound ${i + 1} step${i ? "s" : ""} — Ctrl+Y redoes.`);
                onClose();
              }}
              className="flex w-full items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-left text-[12.5px] hover:bg-shell">
              <span className="w-6 text-right tabular-nums text-ink-muted">{i + 1}</span>
              <span className="flex-1 truncate">{desc}</span>
              <span className="text-[11px] font-medium text-accent">undo to here</span>
            </button>
          ))}
        </div>
        <p className="mt-3 text-[11.5px] text-ink-muted">
          Last action: {lastAction}
        </p>
      </div>
    </Modal>
  );
}

/* ---------- about ---------- */

export function AboutModal({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="About Medici" onClose={onClose} width="w-[420px]"
      footer={
        <>
          <div className="flex-1" />
          <button onClick={onClose}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell">
            Close
          </button>
        </>
      }>
      <div className="flex flex-col items-center gap-2 px-6 py-6 text-center">
        <Logo size={56} />
        <div className="mt-1 text-[18px] font-bold">Medici</div>
        <div className="text-[12.5px] italic text-ink-muted">
          Patron Master — a free, open-source tool for creators
        </div>
        <div className="text-[12.5px] text-ink-muted">{APP_VERSION}</div>
        <div className="mt-2 text-[12px] leading-relaxed text-ink-muted">
          Everything lives on this computer — your data and API keys
          never leave your control.
        </div>
        <div className="mt-1 text-[11.5px] text-ink-muted">
          Patron Master · © Tool Smithy
        </div>
      </div>
    </Modal>
  );
}
