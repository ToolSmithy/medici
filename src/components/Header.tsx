import { Check, RefreshCw, Unplug } from "lucide-react";
import { useStore } from "../data/store";

function age(iso: string): string {
  if (!iso) return "never";
  const mins = (Date.now() - new Date(iso).getTime()) / 60000;
  if (mins < 60) return `${Math.max(1, Math.round(mins))} min ago`;
  if (mins < 2880) return `${(mins / 60).toFixed(1)} hours ago`;
  return `${(mins / 1440).toFixed(1)} days ago`;
}

export function Header({ onPatreon, onAccount }: {
  onPatreon: () => void;
  onAccount: () => void;
}) {
  const { patrons, demo, lastImport, patreon, syncing } = useStore();
  const active = patrons.filter((p) => p.status === "Active patron").length;
  const free = patrons.filter((p) => p.status === "Free member").length;
  const linked = patreon.linked;
  return (
    <header className="flex items-center gap-4 border-b border-line bg-card px-5 py-2.5">
      <div className="text-[12.5px] text-ink-muted">
        {patrons.length.toLocaleString()} on file ({active.toLocaleString()}{" "}
        active paid, {free.toLocaleString()} free)
        {syncing !== null
          ? ` · syncing… ${syncing.toLocaleString()} members`
          : demo ? " · demo data"
          : ` · ${linked ? "synced" : "imported"} ${age(
              linked && patreon.lastSync ? patreon.lastSync : lastImport)}`}
      </div>
      <div className="flex-1" />
      <button
        onClick={onPatreon}
        title={linked
          ? `Linked to ${patreon.campaignName || "Patreon"} — click to manage`
          : "Not linked — click to set up"}
        className={
          "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium transition-colors " +
          (linked
            ? "bg-ok/10 text-ok hover:bg-ok/20"
            : "bg-shell text-ink-muted hover:bg-line")
        }
      >
        {syncing !== null
          ? <><RefreshCw size={13} className="animate-spin" /> Syncing…</>
          : linked
            ? <><Check size={13} strokeWidth={3} /> Patreon linked</>
            : <><Unplug size={13} /> Link Patreon</>}
      </button>
      <button
        onClick={onAccount}
        title="Switch account"
        className="grid size-8 place-items-center rounded-full bg-accent text-[13px] font-bold text-white transition-transform hover:scale-105"
      >
        D
      </button>
    </header>
  );
}
