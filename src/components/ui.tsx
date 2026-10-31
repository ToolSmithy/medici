/** Shared form atoms — the start of the Tool Smithy component kit. */
import { Check, Minus, Plus } from "lucide-react";

export function Checkbox({ label, hint, on, onChange }: {
  label: string; hint?: string; on: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-[12.5px]" title={hint}>
      <button
        role="checkbox"
        aria-checked={on}
        onClick={() => onChange(!on)}
        className={
          "grid size-4 place-items-center rounded border transition-colors " +
          (on ? "border-accent bg-accent text-white" : "border-line bg-card")
        }
      >
        {on && <Check size={11} strokeWidth={3.5} />}
      </button>
      {label}
    </label>
  );
}

export function Stepper({ value, onChange, min = 0, max = 400, step = 1, width = "w-11" }: {
  value: number; onChange: (v: number) => void;
  min?: number; max?: number; step?: number; width?: string;
}) {
  const clamp = (v: number) => Math.max(min, Math.min(max, v));
  return (
    <span className="inline-flex items-center gap-1">
      <button
        onClick={() => onChange(clamp(value - step))}
        className="grid size-6 place-items-center rounded-md border border-line hover:bg-shell"
      >
        <Minus size={12} />
      </button>
      <input
        value={value}
        onChange={(e) => {
          const n = parseInt(e.target.value, 10);
          if (!Number.isNaN(n)) onChange(clamp(n));
        }}
        className={width + " rounded-md border border-line bg-card px-1 py-0.5 text-center text-[12.5px] outline-none focus:ring-2 focus:ring-accent/30"}
      />
      <button
        onClick={() => onChange(clamp(value + step))}
        className="grid size-6 place-items-center rounded-md border border-line hover:bg-shell"
      >
        <Plus size={12} />
      </button>
    </span>
  );
}

/** Cycle-stepper for values that wrap (hours, quarter-hours). */
export function CycleStepper<T extends string | number>({ values, value, onChange }: {
  values: readonly T[]; value: T; onChange: (v: T) => void;
}) {
  const i = values.indexOf(value);
  const stepTo = (d: number) =>
    onChange(values[(i + d + values.length) % values.length]);
  return (
    <span className="inline-flex items-center gap-1">
      <button onClick={() => stepTo(-1)}
        className="grid size-6 place-items-center rounded-md border border-line hover:bg-shell">
        <Minus size={12} />
      </button>
      <span className="w-8 rounded-md border border-line bg-card px-1 py-0.5 text-center text-[12.5px] tabular-nums">
        {value}
      </span>
      <button onClick={() => stepTo(1)}
        className="grid size-6 place-items-center rounded-md border border-line hover:bg-shell">
        <Plus size={12} />
      </button>
    </span>
  );
}

export function Opt({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1 text-[12px] font-medium text-ink-muted">{label}</div>
      {children}
    </div>
  );
}
