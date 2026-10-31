/** The annotated trend chart shared by Activity and Revenue: SVG
 *  area+line, hover crosshair (date top-centre, value chip at the
 *  cursor), post markers on the line, note pins above it, and
 *  click-to-add-note. */
import { MapPin } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ChartMarker, SeriesPoint } from "../mock/analytics";

const H = 250;
const PAD_L = 48, PAD_R = 14, PAD_T = 26, PAD_B = 24;

export function TrendChart({ series, markers, valueFmt, onAddNote, color = "var(--color-accent)" }: {
  series: SeriesPoint[];
  markers: ChartMarker[];
  valueFmt: (v: number) => string;
  onAddNote?: (date: string, text: string) => void;
  color?: string;
}) {
  const holderRef = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(900);
  const [hover, setHover] = useState<number | null>(null);
  const [notePrompt, setNotePrompt] = useState<{ date: string; x: number } | null>(null);
  const [noteText, setNoteText] = useState("");

  useEffect(() => {
    const el = holderRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  const { xFor, yFor, path, area, lo, hi } = useMemo(() => {
    const vals = series.map((p) => p.value);
    const lo = Math.min(...vals) * 0.97;
    const hi = Math.max(...vals) * 1.03;
    const xFor = (i: number) =>
      PAD_L + (i / Math.max(1, series.length - 1)) * (W - PAD_L - PAD_R);
    const yFor = (v: number) =>
      PAD_T + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - PAD_T - PAD_B);
    const pts = series.map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.value).toFixed(1)}`);
    const path = "M" + pts.join(" L");
    const area = path + ` L${xFor(series.length - 1).toFixed(1)},${H - PAD_B}` +
      ` L${PAD_L},${H - PAD_B} Z`;
    return { xFor, yFor, path, area, lo, hi };
  }, [series, W]);

  const idxForDate = (date: string) => series.findIndex((p) => p.date >= date);

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const i = Math.round(((x - PAD_L) / (W - PAD_L - PAD_R)) * (series.length - 1));
    setHover(Math.max(0, Math.min(series.length - 1, i)));
  };

  const fmtDate = (isoDate: string) => {
    const d = new Date(isoDate + "T12:00");
    return d.toLocaleDateString("en-AU", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  };

  const visMarkers = markers
    .map((m) => ({ ...m, i: idxForDate(m.date) }))
    .filter((m) => m.i > 0 && m.i < series.length);

  return (
    <div ref={holderRef} className="relative">
      <svg
        width={W} height={H}
        onMouseMove={onMove}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => {
          if (!onAddNote || hover === null) return;
          const rect = e.currentTarget.getBoundingClientRect();
          setNotePrompt({ date: series[hover].date, x: e.clientX - rect.left });
          setNoteText("");
        }}
        className={onAddNote ? "cursor-crosshair" : ""}
      >
        {/* gridlines */}
        {[0.25, 0.5, 0.75, 1].map((f) => {
          const v = lo + (hi - lo) * f;
          return (
            <g key={f}>
              <line x1={PAD_L} x2={W - PAD_R} y1={yFor(v)} y2={yFor(v)}
                className="stroke-line" strokeWidth={1} />
              <text x={PAD_L - 6} y={yFor(v) + 3} textAnchor="end"
                className="fill-ink-muted text-[9.5px]">{valueFmt(v)}</text>
            </g>
          );
        })}
        <path d={area} fill={color} opacity={0.09} />
        <path d={path} fill="none" stroke={color} strokeWidth={2} />
        {/* markers */}
        {visMarkers.map((m, k) => {
          const x = xFor(m.i);
          const y = yFor(series[m.i].value);
          return m.kind === "post" ? (
            <circle key={k} cx={x} cy={y} r={4}
              className="fill-card" stroke={color} strokeWidth={2.5}>
              <title>{m.label} — {fmtDate(m.date)}</title>
            </circle>
          ) : (
            <g key={k} transform={`translate(${x - 6}, ${y - 24})`}>
              <title>{m.label} — {fmtDate(m.date)}</title>
              <MapPin size={13} className="stroke-warn fill-warn/30" />
            </g>
          );
        })}
        {/* hover crosshair */}
        {hover !== null && (
          <g>
            <line x1={xFor(hover)} x2={xFor(hover)} y1={PAD_T - 4} y2={H - PAD_B}
              className="stroke-ink-muted" strokeWidth={1} strokeDasharray="3 3" />
            <circle cx={xFor(hover)} cy={yFor(series[hover].value)} r={4} fill={color} />
            <text x={W / 2} y={13} textAnchor="middle"
              className="fill-ink text-[11px] font-semibold">
              {fmtDate(series[hover].date)}
            </text>
          </g>
        )}
      </svg>
      {/* value chip at the cursor */}
      {hover !== null && (
        <div
          className="pointer-events-none absolute z-10 -translate-y-9 rounded-md border border-line bg-card px-2 py-0.5 text-[11.5px] font-semibold tabular-nums shadow-md"
          style={{ left: Math.min(xFor(hover) + 10, W - 90), top: yFor(series[hover].value) }}
        >
          {valueFmt(series[hover].value)}
        </div>
      )}
      {/* add-note popover */}
      {notePrompt && onAddNote && (
        <div
          className="animate-modal-in absolute z-20 w-60 rounded-xl border border-line bg-card p-2.5 shadow-2xl"
          style={{ left: Math.min(notePrompt.x, W - 260), top: 36 }}
        >
          <div className="mb-1.5 text-[11.5px] font-semibold text-ink-muted">
            Pin a note on {fmtDate(notePrompt.date)}
          </div>
          <input
            autoFocus
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && noteText.trim()) {
                onAddNote(notePrompt.date, noteText.trim());
                setNotePrompt(null);
              }
              if (e.key === "Escape") setNotePrompt(null);
            }}
            placeholder="What happened here?"
            className="w-full rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px] outline-none focus:ring-2 focus:ring-accent/30"
          />
          <div className="mt-2 flex justify-end gap-1.5">
            <button onClick={() => setNotePrompt(null)}
              className="rounded-md px-2 py-1 text-[11.5px] text-ink-muted hover:bg-shell">
              Cancel
            </button>
            <button
              onClick={() => {
                if (noteText.trim()) {
                  onAddNote(notePrompt.date, noteText.trim());
                  setNotePrompt(null);
                }
              }}
              className="rounded-md bg-accent px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-accent-dark"
            >
              Pin note
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function StatCard({ label, value, sub, tone }: {
  label: string; value: string; sub?: string; tone?: "ok" | "bad";
}) {
  return (
    <div className="rounded-xl border border-line bg-card px-4 py-3 shadow-sm">
      <div className="text-[11.5px] text-ink-muted">{label}</div>
      <div className={
        "mt-0.5 text-[20px] font-bold tabular-nums " +
        (tone === "ok" ? "text-ok" : tone === "bad" ? "text-accent" : "text-ink")
      }>
        {value}
      </div>
      {sub && <div className="text-[11px] text-ink-muted">{sub}</div>}
    </div>
  );
}
