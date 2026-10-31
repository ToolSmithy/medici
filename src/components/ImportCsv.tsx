/** CSV import flow: hidden file input → parse → guardrail confirm →
 *  merge. Used from the welcome card, the Patreon-link popup and
 *  Settings. */
import { useRef, useState } from "react";
import { ImportNeedsConfirm, useStore } from "../data/store";
import { Modal } from "./Modal";
import { useToast } from "./toast";

export function useCsvImport() {
  const { importCsv } = useStore();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [confirm, setConfirm] = useState<{
    text: string; missing: number; total: number;
  } | null>(null);

  const run = (text: string, force = false) => {
    try {
      const s = importCsv(text, force);
      toast(`Imported ${s.total} members — ${s.added} new` +
        (s.missing ? `, ${s.missing} no longer listed (kept)` : "") + ".");
      setConfirm(null);
    } catch (e) {
      if (e instanceof ImportNeedsConfirm) {
        setConfirm({ text, missing: e.summary.missing, total: e.summary.total });
      } else {
        toast(e instanceof Error ? e.message : "That CSV couldn't be read.");
      }
    }
  };

  const pick = () => {
    if (!inputRef.current) {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".csv,text/csv";
      input.onchange = async () => {
        const f = input.files?.[0];
        if (f) run(await f.text());
        input.value = "";
      };
      inputRef.current = input;
    }
    inputRef.current.click();
  };

  const confirmModal = confirm ? (
    <Modal title="Large drop in members" onClose={() => setConfirm(null)}
      width="w-[460px]"
      footer={
        <>
          <button
            onClick={() => run(confirm.text, true)}
            className="rounded-lg bg-warn px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:brightness-110"
          >
            Import anyway
          </button>
          <div className="flex-1" />
          <button onClick={() => setConfirm(null)}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell">
            Cancel
          </button>
        </>
      }>
      <p className="px-5 py-4 text-[13px] leading-relaxed text-ink-muted">
        This CSV lists <b className="text-ink">{confirm.total}</b> members,
        but <b className="text-accent">{confirm.missing}</b> of your current
        patrons are missing from it — more than 10%. That usually means a
        partial or wrong-campaign export. Nobody is deleted either way
        (missing patrons are kept and flagged), but double-check before
        importing.
      </p>
    </Modal>
  ) : null;

  return { pick, confirmModal };
}
