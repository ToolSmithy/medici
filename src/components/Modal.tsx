/** Shared modal shell: dimmed overlay, animated card with title bar
 *  + ✕, Esc and click-outside both close. Every popup builds on it. */
import { X } from "lucide-react";
import { useEffect } from "react";

export function Modal({ title, onClose, width = "w-[560px]", children, footer }: {
  title: string;
  onClose: () => void;
  width?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  return (
    <div
      className="animate-fade-in absolute inset-0 z-50 grid place-items-center bg-ink/40"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className={"animate-modal-in flex max-h-[88%] flex-col rounded-2xl border border-line bg-card shadow-2xl " + width}>
        <div className="flex items-center border-b border-line px-5 py-3.5">
          <div className="text-[15px] font-bold">{title}</div>
          <div className="flex-1" />
          <button
            onClick={onClose}
            className="grid size-7 place-items-center rounded-lg text-ink-muted hover:bg-shell hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer && (
          <div className="flex items-center gap-2 border-t border-line px-5 py-3">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
