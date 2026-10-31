import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { useStore } from "../data/store";
import { GOOGLE_CONSOLE_URL } from "../api/google";
import { Modal } from "./Modal";
import { useToast } from "./toast";

const CATEGORIES = ["General", "Display", "Socials", "Data"] as const;

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={
        "relative h-5.5 w-10 rounded-full transition-colors " +
        (on ? "bg-accent" : "bg-line")
      }
      role="switch"
      aria-checked={on}
    >
      <span
        className={
          "absolute top-0.5 size-4.5 rounded-full bg-white shadow transition-all " +
          (on ? "left-5" : "left-0.5")
        }
      />
    </button>
  );
}

function Row({ label, hint, children }: {
  label: string; hint?: string; children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line/60 py-3 last:border-0">
      <div>
        <div className="text-[13.5px] font-medium">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] text-ink-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function SettingsModal({ onClose, onImport }: {
  onClose: () => void;
  onImport: () => void;
}) {
  const {
    settings, setSettings, resetData, storageKind, demo, patrons,
    analytics, google, googleBusy, linkGoogle, unlinkGoogle, syncGoogle,
    fetchSocial, tierMerge, tierExcluded, baseTiers, mutate,
  } = useStore();
  const [mergeFrom, setMergeFrom] = useState("");
  const [mergeInto, setMergeInto] = useState("");
  const toast = useToast();
  const [cat, setCat] = useState<(typeof CATEGORIES)[number]>("General");
  const [resetArmed, setResetArmed] = useState(false);
  const [ytRef, setYtRef] = useState(settings.youtubeRef);
  const [gFields, setGFields] = useState({ clientId: "", clientSecret: "" });
  const canApi = "__TAURI_INTERNALS__" in window;

  return (
    <Modal title="Settings" onClose={onClose} width="w-[640px]"
      footer={
        <>
          <div className="flex-1" />
          <button
            onClick={onClose}
            className="rounded-lg bg-accent px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-accent-dark"
          >
            Close
          </button>
        </>
      }>
      <div className="flex min-h-0 flex-1">
        <div className="w-36 shrink-0 space-y-0.5 border-r border-line p-2.5">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              className={
                "block w-full rounded-lg px-3 py-2 text-left text-[13px] transition-colors " +
                (cat === c
                  ? "bg-accent-soft font-semibold text-accent"
                  : "text-ink hover:bg-shell")
              }
            >
              {c}
            </button>
          ))}
        </div>
        <div className="min-h-64 flex-1 overflow-y-auto px-5 py-2">
          {cat === "General" && (
            <>
              <Row label="Patreon API connection"
                hint={demo ? "Not linked — running on demo data" : "Linked"}>
                <button className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark">
                  Manage…
                </button>
              </Row>
              <Row label="Consider Patreon data fresh for"
                hint="Auto-resyncs on launch when older (desktop app, when linked)">
                <select
                  value={String(settings.freshHours)}
                  onChange={(e) => setSettings({ freshHours: Number(e.target.value) })}
                  className="rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
                >
                  {[["6", "6 hours"], ["24", "1 day"], ["72", "3 days"],
                    ["168", "1 week"]].map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Row>
              <Row label="Consider the Discord member list fresh for"
                hint="Auto-rechecks the server on launch when older">
                <select
                  value={String(settings.discordFreshHours)}
                  onChange={(e) => setSettings({ discordFreshHours: Number(e.target.value) })}
                  className="rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
                >
                  {[["6", "6 hours"], ["24", "1 day"], ["72", "3 days"],
                    ["168", "1 week"]].map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
                </select>
              </Row>
              <Row label='Confirm before "Deliver ALL"'>
                <Toggle on={settings.confirmAll}
                  onChange={(v) => setSettings({ confirmAll: v })} />
              </Row>
              <Row label="Start on tab">
                <select
                  value={settings.startTab}
                  onChange={(e) => setSettings({ startTab: e.target.value })}
                  className="rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
                >
                  {["Patrons", "Activity", "Revenue", "Accounting", "Rewards",
                    "Fulfilment", "Scroll", "Picker", "Events", "Discord",
                    "Landmarks"].map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </Row>
            </>
          )}
          {cat === "Display" && (
            <>
              <Row label="Dark mode" hint="Saved — follows this toggle, not the OS">
                <Toggle on={settings.dark}
                  onChange={(v) => setSettings({ dark: v })} />
              </Row>
              <Row label="Patreon post markers"
                hint="Dots on the Activity & Revenue charts">
                <Toggle on={settings.markerPosts}
                  onChange={(v) => setSettings({ markerPosts: v })} />
              </Row>
              <Row label="YouTube upload markers"
                hint="From the Socials feed / Google sync">
                <Toggle on={settings.markerVideos}
                  onChange={(v) => setSettings({ markerVideos: v })} />
              </Row>
              <Row label="Date format" hint="Used everywhere dates show">
                <div className="flex overflow-hidden rounded-lg border border-line">
                  {(["dmy", "mdy"] as const).map((f) => (
                    <button
                      key={f}
                      onClick={() => setSettings({ dateFormat: f })}
                      className={
                        "px-3 py-1.5 text-[12.5px] font-medium transition-colors " +
                        (settings.dateFormat === f
                          ? "bg-accent text-white"
                          : "bg-card text-ink-muted hover:bg-shell")
                      }
                    >
                      {f === "dmy" ? "D/M/Y" : "M/D/Y"}
                    </button>
                  ))}
                </div>
              </Row>
            </>
          )}
          {cat === "Socials" && (
            <>
              <Row label="YouTube channel"
                hint="URL, @handle or channel ID — the free public feed pulls the ~15 latest uploads each fetch, so history accumulates. Uploads show as markers on the Activity & Revenue charts.">
                <div className="flex items-center gap-2">
                  <input value={ytRef}
                    onChange={(e) => setYtRef(e.target.value)}
                    placeholder="@yourchannel"
                    className="w-44 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px] outline-none focus:ring-2 focus:ring-accent/30" />
                  <button
                    onClick={async () => {
                      if (!canApi) {
                        toast("Fetching YouTube needs the desktop app (browser preview can't reach it).");
                        return;
                      }
                      if (!ytRef.trim()) { toast("Enter the channel first."); return; }
                      try {
                        setSettings({ youtubeRef: ytRef.trim() });
                        const n = await fetchSocial(ytRef.trim());
                        toast(`Fetched the uploads feed — ${n} new video${n === 1 ? "" : "s"}.`);
                      } catch (e) {
                        toast(e instanceof Error ? e.message : "Fetch failed.");
                      }
                    }}
                    disabled={googleBusy !== null}
                    className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-50">
                    Fetch
                  </button>
                </div>
              </Row>
              <Row label="Videos on file"
                hint="From feed fetches and Google syncs together.">
                <span className="text-[12px] font-medium text-ink-muted">
                  {analytics.socialPosts.length.toLocaleString()} uploads
                  {Object.keys(analytics.ytRevenue).length > 0 &&
                    ` · revenue for ${Object.keys(analytics.ytRevenue).length} months`}
                </span>
              </Row>
              <Row label="Google account (optional)"
                hint={google.linked
                  ? `Linked — YouTube channel '${google.channelTitle}'. Sync pulls the FULL upload history and monthly estimated revenue (view-only scopes) into Accounting.`
                  : "For the full upload archive + monthly revenue in Accounting. Create an OAuth client (Desktop app) in the Google console, paste it here, then consent in the browser. View-only scopes."}>
                {google.linked ? (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={async () => {
                        try {
                          const r = await syncGoogle();
                          toast(`Synced ${r.videos} videos and ${r.months} revenue months.`);
                        } catch (e) {
                          toast(e instanceof Error ? e.message : "Sync failed.");
                        }
                      }}
                      disabled={googleBusy !== null}
                      className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-50">
                      {googleBusy ?? "Sync now"}
                    </button>
                    <button
                      onClick={() => { unlinkGoogle(); toast("Unlinked Google — tokens forgotten."); }}
                      className="rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-medium text-ink-muted hover:bg-shell">
                      Unlink
                    </button>
                  </div>
                ) : (
                  <a href={GOOGLE_CONSOLE_URL} target="_blank" rel="noreferrer"
                    className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1.5 text-[12px] font-medium hover:bg-shell">
                    Google console <ExternalLink size={11} />
                  </a>
                )}
              </Row>
              {!google.linked && (
                <div className="flex items-end gap-2.5 py-3">
                  <label className="block flex-1">
                    <div className="mb-1 text-[11.5px] font-medium text-ink-muted">Client ID</div>
                    <input value={gFields.clientId}
                      onChange={(e) => setGFields((f) => ({ ...f, clientId: e.target.value }))}
                      className="w-full rounded-lg border border-line bg-shell px-2.5 py-1.5 font-mono text-[11.5px] outline-none focus:ring-2 focus:ring-accent/30" />
                  </label>
                  <label className="block w-44">
                    <div className="mb-1 text-[11.5px] font-medium text-ink-muted">Client Secret</div>
                    <input type="password" value={gFields.clientSecret}
                      onChange={(e) => setGFields((f) => ({ ...f, clientSecret: e.target.value }))}
                      className="w-full rounded-lg border border-line bg-shell px-2.5 py-1.5 font-mono text-[11.5px] outline-none focus:ring-2 focus:ring-accent/30" />
                  </label>
                  <button
                    onClick={async () => {
                      if (!canApi) {
                        toast("Linking Google needs the desktop app (browser preview can't run the consent flow).");
                        return;
                      }
                      if (!gFields.clientId.trim() || !gFields.clientSecret.trim()) {
                        toast("Paste both OAuth client values first.");
                        return;
                      }
                      try {
                        const name = await linkGoogle({
                          clientId: gFields.clientId.trim(),
                          clientSecret: gFields.clientSecret.trim(),
                        });
                        toast(`Linked — YouTube channel '${name}' ✓. Use Sync now to pull history + revenue.`);
                        setGFields({ clientId: "", clientSecret: "" });
                      } catch (e) {
                        toast(e instanceof Error ? e.message : "Linking failed.");
                      }
                    }}
                    disabled={googleBusy !== null}
                    className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-50">
                    {googleBusy ?? "Link…"}
                  </button>
                </div>
              )}
            </>
          )}
          {cat === "Data" && (
            <>
              <Row label="Import a Patreon members CSV"
                hint="patreon.com → Audience → Download CSV. Your notes, statuses and deliveries always survive imports.">
                <button
                  onClick={() => { onClose(); onImport(); }}
                  className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark"
                >
                  Import…
                </button>
              </Row>
              <Row label="Where your data lives"
                hint={storageKind === "file"
                  ? "A local folder on this computer (%APPDATA%\\com.toolsmithy.medici) — nothing leaves your machine"
                  : "This browser's local storage (dev preview mode)"}>
                <span className="text-[12px] font-medium text-ink-muted">
                  {patrons.length.toLocaleString()} patrons on file
                </span>
              </Row>
              <Row label="Tier tools — Combine"
                hint="Fold one tier group into another, e.g. an archived tier the auto-folding can't recognise still counts as its successor. Applies everywhere, undoable.">
                <div className="flex items-center gap-1.5">
                  <select value={mergeFrom}
                    onChange={(e) => setMergeFrom(e.target.value)}
                    className="max-w-32 rounded-lg border border-line bg-card px-1.5 py-1.5 text-[12px] outline-none">
                    <option value="">tier…</option>
                    {baseTiers.filter((t) => t !== "Free" && !tierMerge[t])
                      .map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <span className="text-[12px] text-ink-muted">into</span>
                  <select value={mergeInto}
                    onChange={(e) => setMergeInto(e.target.value)}
                    className="max-w-32 rounded-lg border border-line bg-card px-1.5 py-1.5 text-[12px] outline-none">
                    <option value="">tier…</option>
                    {baseTiers.filter((t) => t !== "Free" && t !== mergeFrom)
                      .map((t) => <option key={t}>{t}</option>)}
                  </select>
                  <button
                    onClick={() => {
                      if (mergeFrom && mergeInto && mergeFrom !== mergeInto) {
                        mutate(`Combine tier '${mergeFrom}' into '${mergeInto}'`, {
                          tierMerge: { ...tierMerge, [mergeFrom]: mergeInto },
                        });
                        setMergeFrom(""); setMergeInto("");
                      }
                    }}
                    disabled={!mergeFrom || !mergeInto}
                    className="rounded-lg bg-accent px-2.5 py-1.5 text-[12px] font-semibold text-white hover:bg-accent-dark disabled:opacity-40">
                    Combine
                  </button>
                </div>
              </Row>
              {Object.keys(tierMerge).length > 0 && (
                <div className="space-y-1 border-b border-line/60 py-2">
                  {Object.entries(tierMerge).map(([from, into]) => (
                    <div key={from} className="flex items-center gap-2 text-[12.5px]">
                      <span className="font-medium">{from}</span>
                      <span className="text-ink-muted">→ {into}</span>
                      <div className="flex-1" />
                      <button
                        onClick={() => {
                          const next = { ...tierMerge };
                          delete next[from];
                          mutate(`Uncombine tier '${from}'`, { tierMerge: next });
                        }}
                        className="rounded px-1.5 text-[11px] text-ink-muted hover:bg-line">
                        remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <Row label="Tier tools — Exclude"
                hint="Hidden from tier lists and tools; the patrons themselves stay.">
                <div className="flex max-w-72 flex-wrap justify-end gap-1">
                  {baseTiers.filter((t) => t !== "Free").map((t) => {
                    const off = tierExcluded.includes(t);
                    return (
                      <button key={t}
                        onClick={() => mutate(
                          off ? `Include tier '${t}'` : `Exclude tier '${t}'`,
                          { tierExcluded: off
                              ? tierExcluded.filter((x) => x !== t)
                              : [...tierExcluded, t] })}
                        className={"rounded-full border px-2 py-0.5 text-[11.5px] font-medium transition-all "
                          + (off
                            ? "border-accent/40 text-accent line-through"
                            : "border-line text-ink-muted hover:bg-shell")}>
                        {t}
                      </button>
                    );
                  })}
                </div>
              </Row>
              <Row label="Factory reset"
                hint={resetArmed
                  ? "Click again to wipe everything and return to the demo data."
                  : "Wipes patrons, rewards, deliveries and notes — back to the demo seed."}>
                <button
                  onClick={() => {
                    if (!resetArmed) { setResetArmed(true); return; }
                    resetData();
                    setResetArmed(false);
                    toast("Factory reset done — demo data restored (Ctrl+Z undoes it).");
                  }}
                  className={
                    "rounded-lg px-3 py-1.5 text-[12.5px] font-semibold transition-colors " +
                    (resetArmed
                      ? "bg-accent text-white hover:bg-accent-dark"
                      : "border border-accent/40 text-accent hover:bg-accent-soft")
                  }
                >
                  {resetArmed ? "Really reset" : "Reset…"}
                </button>
              </Row>
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}
