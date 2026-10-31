import { useState } from "react";
import { useStore } from "../mock/store";
import { Modal } from "./Modal";

const ICONS = ["⭐", "❌", "🔎", "💀", "💩", "👀", "🚩", "🛎️", "⚡",
  "❤️", "💥", "🚫", "‼️", "❓", "✅", "📌", "🎁", "💤"];

export function NoteEditorModal({ patronId, onClose }: {
  patronId: string;
  onClose: () => void;
}) {
  const { patrons, setNote } = useStore();
  const p = patrons.find((x) => x.id === patronId)!;
  const [icon, setIcon] = useState(p.noteIcon);
  const [short, setShort] = useState(p.noteShort);
  const [long, setLong] = useState("");

  return (
    <Modal title={`Note — ${p.name}`} onClose={onClose} width="w-[480px]"
      footer={
        <>
          <button
            onClick={() => { setNote(p.id, icon, short.trim()); onClose(); }}
            className="rounded-lg bg-accent px-4 py-1.5 text-[13px] font-semibold text-white hover:bg-accent-dark"
          >
            Save
          </button>
          <button
            onClick={() => { setNote(p.id, "", ""); onClose(); }}
            className="rounded-lg border border-line px-3 py-1.5 text-[13px] font-medium text-ink-muted hover:bg-shell"
          >
            Clear note
          </button>
          <div className="flex-1" />
          <button onClick={onClose}
            className="rounded-lg border border-line px-3 py-1.5 text-[13px] font-medium hover:bg-shell">
            Cancel
          </button>
        </>
      }>
      <div className="space-y-4 px-5 py-4">
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-ink-muted">
            Icon (shows in the row)
          </div>
          <div className="flex flex-wrap gap-1">
            {ICONS.map((ic) => (
              <button
                key={ic}
                onClick={() => setIcon(icon === ic ? "" : ic)}
                className={
                  "grid size-8 place-items-center rounded-lg text-[15px] transition-all " +
                  (icon === ic
                    ? "bg-accent-soft ring-2 ring-accent"
                    : "bg-shell hover:bg-line")
                }
              >
                {ic}
              </button>
            ))}
          </div>
        </div>
        <label className="block">
          <div className="mb-1.5 text-[12px] font-medium text-ink-muted">
            Short note (shows in the row)
          </div>
          <input
            value={short}
            onChange={(e) => setShort(e.target.value)}
            autoFocus
            className="w-full rounded-lg border border-line bg-card px-3 py-2 text-[13.5px] outline-none focus:ring-2 focus:ring-accent/30"
          />
        </label>
        <label className="block">
          <div className="mb-1.5 text-[12px] font-medium text-ink-muted">
            Detailed note
          </div>
          <textarea
            value={long}
            onChange={(e) => setLong(e.target.value)}
            rows={5}
            className="w-full resize-none rounded-lg border border-line bg-card px-3 py-2 text-[13.5px] outline-none focus:ring-2 focus:ring-accent/30"
          />
        </label>
      </div>
    </Modal>
  );
}
