import { BadgeCheck, Download, Redo2, Settings, Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { checkForUpdate } from "../lib/updater";
import { CAMPAIGN } from "../mock/data";
import { useStore } from "../mock/store";

export function BottomBar({ onSettings, onVersions, onHistory }: {
  onSettings: () => void;
  onVersions: () => void;
  onHistory: () => void;
}) {
  const { lastAction, canUndo, canRedo, undo, redo } = useStore();
  const [newVersion, setNewVersion] = useState<string | null>(null);

  // silent launch check — dormant until the repo serves updates
  useEffect(() => {
    void checkForUpdate().then((u) => {
      if (u) setNewVersion(u.version);
    });
  }, []);

  return (
    <footer className="relative flex items-center gap-2 border-t border-line bg-card px-3 py-2">
      <button
        onClick={onSettings}
        className="grid size-8 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-shell hover:text-ink"
        title="Settings"
      >
        <Settings size={17} />
      </button>
      <button
        onClick={undo}
        disabled={!canUndo}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] text-ink transition-colors hover:bg-shell disabled:opacity-40"
      >
        <Undo2 size={15} /> Undo
      </button>
      <button
        onClick={redo}
        disabled={!canRedo}
        className="flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12.5px] text-ink transition-colors hover:bg-shell disabled:opacity-40"
      >
        <Redo2 size={15} /> Redo
      </button>
      <span className="text-[11px] text-ink-muted">Ctrl+Z / Ctrl+Y</span>

      <button
        onClick={onHistory}
        title="Click for the full undo history"
        className="absolute left-1/2 -translate-x-1/2 rounded-lg px-2 py-0.5 text-[12.5px] font-semibold text-accent transition-colors hover:bg-accent-soft"
      >
        LAST ACTION: {lastAction}
      </button>

      <div className="flex-1" />
      <button
        onClick={onVersions}
        className={
          "flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] transition-colors " +
          (newVersion
            ? "bg-accent font-semibold text-white hover:bg-accent-dark"
            : "text-ink-muted hover:bg-shell")
        }
        title={newVersion
          ? `Medici ${newVersion} is out — click to install`
          : "You're on the latest version — click for version history"}
      >
        Medici {CAMPAIGN.version}
        {newVersion ? (
          <span className="flex items-center gap-1">
            <Download size={13} /> {newVersion} available
          </span>
        ) : (
          <span className="flex items-center gap-1 text-ok">
            <BadgeCheck size={14} /> latest
          </span>
        )}
      </button>
    </footer>
  );
}
