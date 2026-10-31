import { Check, ExternalLink, RefreshCw, ShieldCheck, UserMinus } from "lucide-react";
import { useMemo, useState } from "react";
import { discordRows, type DiscordColor, type DiscordMember } from "../api/discord";
import { tierMeta } from "../mock/data";
import { useStore } from "../mock/store";
import { useToast } from "./toast";
import { Checkbox } from "./ui";

/** Invented server members for the demo seed, so the page shows its
 *  behaviour before a real bot is linked. */
function demoMembers(patrons: { name: string; discord: string }[]): DiscordMember[] {
  const out: DiscordMember[] = [];
  for (const p of patrons) {
    if (!p.discord || p.name.length % 3 === 0) continue;
    out.push({
      id: `demo-${p.discord}`, username: p.discord,
      globalName: p.name, nick: "", bot: false, joinedAt: "2025-06-01",
    });
  }
  out.push(
    { id: "demo-pixelraider", username: "pixelraider", globalName: "",
      nick: "", bot: false, joinedAt: "2025-01-15" },
    { id: "demo-ghostviewer22", username: "ghostviewer22", globalName: "",
      nick: "", bot: false, joinedAt: "2024-11-02" },
    { id: "demo-medicibot", username: "MediciBot", globalName: "",
      nick: "", bot: true, joinedAt: "2024-01-01" },
    { id: "demo-modmate", username: "ModMate", globalName: "",
      nick: "", bot: true, joinedAt: "2024-01-01" },
  );
  return out;
}

const COLOR_ROW: Record<DiscordColor, string> = {
  red: "bg-red-500/8 dark:bg-red-950/35",
  yellow: "bg-amber-400/10 dark:bg-amber-950/25",
  green: "bg-emerald-500/6 dark:bg-emerald-950/20",
  grey: "",
  bot: "",
  unknown: "",
};
const COLOR_LABEL: Record<DiscordColor, string> = {
  red: "text-accent font-semibold",
  yellow: "text-warn font-semibold",
  green: "text-ok",
  grey: "text-ink-muted",
  bot: "text-ink-muted",
  unknown: "text-ink-muted",
};

export function DiscordPage() {
  const {
    demo, patrons, tiers, discordCfg, discordState, discordTiers,
    discordAllowed, discordChecking, linkDiscord, unlinkDiscord,
    checkDiscord, kickDiscord, mutate,
  } = useStore();
  const toast = useToast();
  const [show, setShow] = useState("Everything");
  const [hideBots, setHideBots] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [fields, setFields] = useState({ botToken: "", guildId: "" });
  const [tierPick, setTierPick] = useState(false);
  const [confirmKick, setConfirmKick] = useState(false);
  const canApi = "__TAURI_INTERNALS__" in window;

  const demoMode = demo && !discordCfg.linked;
  const members = useMemo(
    () => demoMode ? demoMembers(patrons) : discordState.members,
    [demoMode, patrons, discordState]);
  const checked = demoMode || !!discordState.lastCheck;

  const rows = useMemo(() => {
    let out = discordRows(patrons, discordTiers, members,
      discordAllowed, checked);
    if (hideBots) out = out.filter((r) => r.color !== "bot");
    if (show === "Problems only") {
      out = out.filter((r) => r.color === "red" || r.color === "yellow");
    }
    return out.map((r) => ({
      ...r, rowKey: r.key ?? `m:${r.memberId}`,
    }));
  }, [patrons, discordTiers, members, discordAllowed, checked,
      hideBots, show]);

  const counts = useMemo(() => ({
    in: rows.filter((r) => r.color === "green").length,
    wrong: rows.filter((r) => r.color === "red").length,
    missing: rows.filter((r) => r.color === "yellow").length,
    allowed: rows.filter((r) => r.color === "grey").length,
  }), [rows]);

  const selectedRow = rows.find((r) => r.rowKey === selected);
  const accessTiers = tiers.filter((t) => t !== "Free");

  const link = async () => {
    if (!canApi) {
      toast("Linking Discord needs the desktop app (browser preview can't reach the API).");
      return;
    }
    if (!fields.botToken.trim() || !fields.guildId.trim()) {
      toast("Paste both the bot token and the server id first.");
      return;
    }
    try {
      const n = await linkDiscord({
        botToken: fields.botToken.trim(), guildId: fields.guildId.trim(),
      });
      toast(`Linked — ${n.toLocaleString()} server members fetched.`);
      setFields({ botToken: "", guildId: "" });
    } catch (e) {
      toast(e instanceof Error ? e.message : "Linking failed.");
    }
  };

  const kick = async () => {
    if (!selectedRow?.memberId) return;
    setConfirmKick(false);
    if (demoMode) {
      toast("Demo data — link a real bot to remove members.");
      return;
    }
    try {
      await kickDiscord(selectedRow.memberId);
      toast(`Removed ${selectedRow.name} from the server.`);
      setSelected(null);
    } catch (e) {
      toast(e instanceof Error
        ? `Kick failed — ${e.message}`
        : "Kick failed (the bot needs Kick Members and a role above theirs).");
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 p-4"
      onClick={() => { setTierPick(false); setConfirmKick(false); }}>
      {/* connection banner */}
      {!discordCfg.linked && !demoMode && (
        <div className="space-y-2.5 rounded-xl border border-line bg-card px-4 py-3 text-[13px] shadow-sm">
          <div className="font-bold">Link your Discord server</div>
          <div className="text-ink-muted">
            One-time setup: create a bot at the Discord developer portal,
            enable <b>Server Members Intent</b> under Bot, invite it to your
            server (it needs <b>Kick Members</b> to remove people), then
            paste its token and your server id (right-click the server →
            Copy Server ID, with developer mode on).
            <a href="https://discord.com/developers/applications"
              target="_blank" rel="noreferrer"
              className="ml-2 inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-accent-dark">
              Open the portal <ExternalLink size={11} />
            </a>
          </div>
          <div className="flex items-end gap-2.5">
            <label className="block flex-1">
              <div className="mb-1 text-[11.5px] font-medium text-ink-muted">Bot token</div>
              <input type="password" value={fields.botToken}
                onChange={(e) => setFields((f) => ({ ...f, botToken: e.target.value }))}
                className="w-full rounded-lg border border-line bg-shell px-2.5 py-1.5 font-mono text-[12px] outline-none focus:ring-2 focus:ring-accent/30" />
            </label>
            <label className="block w-56">
              <div className="mb-1 text-[11.5px] font-medium text-ink-muted">Server id</div>
              <input value={fields.guildId}
                onChange={(e) => setFields((f) => ({ ...f, guildId: e.target.value }))}
                className="w-full rounded-lg border border-line bg-shell px-2.5 py-1.5 font-mono text-[12px] outline-none focus:ring-2 focus:ring-accent/30" />
            </label>
            <button onClick={link} disabled={discordChecking !== null}
              className="rounded-lg bg-accent px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-accent-dark disabled:opacity-50">
              {discordChecking !== null
                ? `Fetching… ${discordChecking.toLocaleString()}` : "Link & fetch members"}
            </button>
          </div>
        </div>
      )}

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-4">
        {discordCfg.linked ? (
          <div className="flex items-center gap-2 rounded-full bg-ok/10 px-2.5 py-1 text-[12px] font-medium text-ok">
            <Check size={13} strokeWidth={3} />
            {members.length.toLocaleString()} server members
            {discordState.lastCheck &&
              ` · checked ${new Date(discordState.lastCheck).toLocaleString()}`}
            <button
              onClick={async () => {
                try {
                  const n = await checkDiscord();
                  toast(`Checked — ${n.toLocaleString()} members in the server.`);
                } catch (e) {
                  toast(e instanceof Error ? e.message : "Check failed.");
                }
              }}
              disabled={discordChecking !== null}
              className="ml-1 flex items-center gap-1 rounded-full bg-ok px-2 py-0.5 text-[11.5px] font-semibold text-white hover:brightness-110 disabled:opacity-50">
              <RefreshCw size={11} />
              {discordChecking !== null
                ? `${discordChecking.toLocaleString()}…` : "Check now"}
            </button>
            <button
              onClick={() => { unlinkDiscord(); toast("Unlinked — bot token forgotten."); }}
              className="rounded-full border border-line px-2 py-0.5 text-[11.5px] font-medium text-ink-muted hover:bg-shell">
              Unlink
            </button>
          </div>
        ) : demoMode && (
          <div className="rounded-full bg-shell px-2.5 py-1 text-[12px] font-medium text-ink-muted">
            Demo server — link a real bot above once you have real data
          </div>
        )}
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
          Show:
          <select
            value={show}
            onChange={(e) => setShow(e.target.value)}
            className="rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] text-ink outline-none"
          >
            {["Everything", "Problems only"].map((o) => <option key={o}>{o}</option>)}
          </select>
        </label>
        <span className="relative text-[12.5px] text-ink-muted">
          Tiers with access:{" "}
          <b className="text-ink">
            {discordTiers.length ? discordTiers.join(", ") : "none chosen"}
          </b>
          <button
            onClick={(e) => { e.stopPropagation(); setTierPick((v) => !v); }}
            className="ml-1.5 rounded-md border border-line px-2 py-0.5 text-[11.5px] font-medium hover:bg-shell">
            Change…
          </button>
          {tierPick && (
            <div onClick={(e) => e.stopPropagation()}
              className="animate-modal-in absolute left-0 top-7 z-50 w-56 rounded-xl border border-line bg-card p-2 shadow-2xl">
              {accessTiers.map((t) => (
                <label key={t} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] text-ink hover:bg-shell">
                  <input type="checkbox"
                    checked={discordTiers.includes(t)}
                    onChange={(e) => mutate("Change Discord access tiers", {
                      discordTiers: e.target.checked
                        ? [...discordTiers, t]
                        : discordTiers.filter((x) => x !== t),
                    })}
                    className="accent-[var(--accent)]" />
                  <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + tierMeta(t).chip}>
                    {t}
                  </span>
                </label>
              ))}
            </div>
          )}
        </span>
        <Checkbox label="Hide bots" on={hideBots} onChange={setHideBots} />
        <div className="flex-1" />
        <span className="text-[12.5px] text-ink-muted">
          {counts.in} in ✓ · <span className="text-accent">{counts.wrong} shouldn't be in</span> ·{" "}
          <span className="text-warn">{counts.missing} missing</span> · {counts.allowed} allowed
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-card shadow-sm">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-card text-left text-[11px] uppercase tracking-wide text-ink-muted">
              {["Discord name", "Patron", "Email", "Tier", "Status", "Patron status / note"].map((h) => (
                <th key={h} className="border-b border-line px-3 py-2.5 font-semibold first:pl-4">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.rowKey}
                onClick={() => setSelected(selected === r.rowKey ? null : r.rowKey)}
                className={
                  (selected === r.rowKey ? "bg-accent-soft " : COLOR_ROW[r.color] + " hover:brightness-[0.98] dark:hover:brightness-110 ") +
                  "transition-colors"
                }
              >
                <td className="border-b border-line/60 px-3 py-2 pl-4 font-medium">{r.discord || "—"}</td>
                <td className="border-b border-line/60 px-3 py-2">{r.kind === "patron" || r.color === "red" ? r.name : "—"}</td>
                <td className="border-b border-line/60 px-3 py-2 text-[12.5px] text-ink-muted">{r.email}</td>
                <td className="border-b border-line/60 px-3 py-2">
                  {r.tier && (
                    <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + tierMeta(r.tier).chip}>
                      {r.tier}
                    </span>
                  )}
                </td>
                <td className={"border-b border-line/60 px-3 py-2 text-[12.5px] " + COLOR_LABEL[r.color]}>
                  {r.status}
                </td>
                <td className="border-b border-line/60 px-3 py-2 text-[12.5px] text-ink-muted">{r.note}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr><td colSpan={6} className="px-4 py-8 text-center text-[12.5px] text-ink-muted">
                {discordTiers.length
                  ? "Nothing to show — run Check now, or widen the Show filter."
                  : "Choose which tiers get Discord access first (Change… above)."}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => {
            if (!selectedRow?.memberId) return;
            const id = selectedRow.memberId;
            mutate("Toggle Allowed exemption", {
              discordAllowed: discordAllowed.includes(id)
                ? discordAllowed.filter((x) => x !== id)
                : [...discordAllowed, id],
            });
          }}
          disabled={!selectedRow?.memberId}
          className="flex items-center gap-1.5 rounded-lg border border-line bg-card px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell disabled:opacity-40"
        >
          <ShieldCheck size={14} /> Toggle Allowed for selected
        </button>
        <span className="relative">
          <button
            onClick={(e) => { e.stopPropagation(); setConfirmKick((v) => !v); }}
            disabled={!selectedRow?.memberId}
            className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-40"
          >
            <UserMinus size={14} /> Remove selected from server…
          </button>
          {confirmKick && selectedRow && (
            <div onClick={(e) => e.stopPropagation()}
              className="animate-modal-in absolute bottom-9 left-0 z-50 w-64 rounded-xl border border-line bg-card p-3 text-[12.5px] shadow-2xl">
              <div className="mb-2">
                Kick <b>{selectedRow.name}</b> ({selectedRow.discord}) from
                the server? They can rejoin with an invite.
              </div>
              <div className="flex gap-2">
                <button onClick={kick}
                  className="rounded-lg bg-accent px-3 py-1 text-[12px] font-semibold text-white hover:bg-accent-dark">
                  Kick
                </button>
                <button onClick={() => setConfirmKick(false)}
                  className="rounded-lg border border-line px-3 py-1 text-[12px] font-medium hover:bg-shell">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </span>
        <div className="flex-1" />
        <span className="text-[12px] text-ink-muted">
          Allowed exemptions are for mods and friends — they stay even without a pledge.
        </span>
      </div>
    </div>
  );
}
