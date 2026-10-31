import { Check, Download, Plus } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  effectiveGoal, forecastValues, monthSpan, monthlyRows, parsePayoutCsv,
  yearSummary, type AcctItem,
} from "../logic/accounting";
import { useStore } from "../mock/store";
import { useToast } from "./toast";
import { Stepper } from "./ui";

const fmt = (n: number) => "$" + Math.round(n).toLocaleString();

const monthLabel = (m: string) =>
  new Date(m + "-15T12:00").toLocaleDateString("en-AU",
    { month: "short", year: "2-digit" });

export function AccountingPage() {
  const { accounting, analytics, patrons, mutate } = useStore();
  const toast = useToast();
  const [hover, setHover] = useState<number | null>(null);
  const [back, setBack] = useState(9);
  const [includeYt, setIncludeYt] = useState(true);
  const [fcOther, setFcOther] = useState(true);
  const [fcCosts, setFcCosts] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const hasYt = Object.keys(analytics.ytRevenue ?? {}).length > 0;

  const months = useMemo(() => monthSpan(back, 3), [back]);
  const cur = new Date().toISOString().slice(0, 7);

  const rows = useMemo(
    () => monthlyRows(accounting, analytics, patrons, months, includeYt),
    [accounting, analytics, patrons, months, includeYt]);
  const forecast = useMemo(
    () => forecastValues(accounting, analytics, patrons, months,
      fcOther, fcCosts),
    [accounting, analytics, patrons, months, fcOther, fcCosts]);
  const [goal, goalAuto] = useMemo(
    () => effectiveGoal(accounting, analytics, patrons),
    [accounting, analytics, patrons]);
  const [ytdIn, ytdEx, ytdNet, yearNet] = useMemo(
    () => yearSummary(accounting, analytics, patrons),
    [accounting, analytics, patrons]);

  const data = rows.map((r) => {
    const isCur = r.month === cur;
    const future = r.month > cur;
    const patreon = future ? 0
      : isCur && r.estFull !== undefined ? r.estFull : r.patreon;
    const other = r.other + r.youtube;
    const total = future ? (forecast[r.month] ?? 0) : patreon + other;
    return {
      month: r.month, patreon, other, costs: r.expenses, total,
      net: total - r.expenses,
      estimate: isCur, future, source: r.source, payout: r.payout,
    };
  });

  const curRow = data.find((d) => d.month === cur);
  const maxY = Math.max(goal,
    ...data.map((d) => Math.max(d.total, d.costs)), 1) * 1.15;

  /* chart geometry */
  const W = 980, H = 240, PAD = 44;
  const bw = (W - PAD * 2) / data.length;
  const y = (v: number) => H - 24 - (v / maxY) * (H - 44);

  const setItems = (items: AcctItem[], desc: string) =>
    mutate(desc, { accounting: { ...accounting, items } });

  const importPayouts = async (file: File) => {
    try {
      const parsed = parsePayoutCsv(await file.text());
      mutate(`Import payout CSV (${Object.keys(parsed).length} months)`, {
        accounting: {
          ...accounting,
          payouts: { ...accounting.payouts, ...parsed },
        },
      });
      toast(`Imported real payouts for ${Object.keys(parsed).length} month(s) ✓`);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Couldn't read that CSV.");
    }
  };

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-4">
      {/* summary cards */}
      <div className="grid grid-cols-5 gap-3">
        {[
          ["Income (this month, est.)", fmt(curRow?.total ?? 0), "text-ink"],
          ["Costs (this month)", fmt(curRow?.costs ?? 0), "text-ink"],
          ["Net (this month, est.)", fmt(curRow?.net ?? 0),
            (curRow?.net ?? 0) >= 0 ? "text-ok" : "text-accent"],
          ["Year to date net", fmt(ytdNet),
            ytdNet >= 0 ? "text-ok" : "text-accent"],
          ["Full-year forecast (net)", fmt(yearNet), "text-ink"],
        ].map(([label, value, cls]) => (
          <div key={label as string} className="rounded-xl border border-line bg-card px-4 py-3 shadow-sm">
            <div className="text-[11.5px] text-ink-muted">{label}</div>
            <div className={"mt-0.5 text-[20px] font-bold tabular-nums " + cls}>{value}</div>
          </div>
        ))}
      </div>

      {/* chart */}
      <div className="relative rounded-xl border border-line bg-card p-4 shadow-sm">
        <div className="mb-2 flex items-center gap-4 text-[12px] text-ink-muted">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-accent" /> Patreon
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-accent/35" /> Other income
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-ink-muted/40" /> Costs
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0 w-5 border-t-2 border-dashed border-ok" />
            Goal {fmt(goal)}/mo{goalAuto ? " (auto)" : ""}
          </span>
          <div className="flex-1" />
          <label className="flex items-center gap-1.5">
            Timeline:
            <select value={String(back)}
              onChange={(e) => setBack(Number(e.target.value))}
              className="rounded-md border border-line bg-card px-1.5 py-1 text-[11.5px] text-ink outline-none">
              {[["6", "6 months"], ["9", "9 months"], ["12", "1 year"],
                ["24", "2 years"]].map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
          {hasYt && (
            <label className="flex cursor-pointer items-center gap-1">
              <input type="checkbox" checked={includeYt}
                onChange={(e) => setIncludeYt(e.target.checked)}
                className="accent-[var(--accent)]" />
              YouTube revenue
            </label>
          )}
          <label className="flex cursor-pointer items-center gap-1"
            title="Add the other-income items to the forecast bars">
            <input type="checkbox" checked={fcOther}
              onChange={(e) => setFcOther(e.target.checked)}
              className="accent-[var(--accent)]" />
            + other income
          </label>
          <label className="flex cursor-pointer items-center gap-1"
            title="Subtract the running costs from the forecast bars">
            <input type="checkbox" checked={fcCosts}
              onChange={(e) => setFcCosts(e.target.checked)}
              className="accent-[var(--accent)]" />
            − subtract costs
          </label>
          <label className="flex items-center gap-2">
            Monthly goal:
            <Stepper value={accounting.goal} min={0} max={99999} step={250}
              width="w-16"
              onChange={(v) => mutate("Set monthly goal", {
                accounting: { ...accounting, goal: v },
              }, true)} />
          </label>
          <button
            onClick={() => fileRef.current?.click()}
            className="flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11.5px] font-medium hover:bg-shell">
            <Download size={12} /> Import payout CSV…
          </button>
          <input ref={fileRef} type="file" accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void importPayouts(f);
              e.target.value = "";
            }} />
        </div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full">
          {/* gridlines */}
          {[0.25, 0.5, 0.75, 1].map((f) => (
            <g key={f}>
              <line x1={PAD} x2={W - PAD} y1={y(maxY * f)} y2={y(maxY * f)}
                className="stroke-line" strokeWidth={1} />
              <text x={PAD - 6} y={y(maxY * f) + 3} textAnchor="end"
                className="fill-ink-muted text-[9px]">
                {fmt(maxY * f)}
              </text>
            </g>
          ))}
          {/* goal line */}
          <line x1={PAD} x2={W - PAD} y1={y(goal)} y2={y(goal)}
            className="stroke-ok" strokeWidth={1.5} strokeDasharray="6 4" />
          {data.map((d, i) => {
            const x0 = PAD + i * bw;
            const barW = bw * 0.3;
            const op = d.future ? 0.3 : d.estimate ? 0.45 : 1;
            return (
              <g key={d.month}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}>
                <rect x={x0} y={0} width={bw} height={H} fill="transparent" />
                {/* income stack (future months: one hatched forecast bar) */}
                <rect x={x0 + bw * 0.14} width={barW}
                  y={y(d.future ? d.total : d.patreon)}
                  height={y(0) - y(d.future ? d.total : d.patreon)}
                  rx={2} className="fill-accent" opacity={op}
                  strokeDasharray={d.future ? "3 2" : undefined}
                  stroke={d.future ? "currentColor" : undefined} />
                {!d.future && (
                  <rect x={x0 + bw * 0.14} width={barW}
                    y={y(d.total)} height={y(d.patreon) - y(d.total)}
                    rx={2} className="fill-accent" opacity={op * 0.35} />
                )}
                {/* costs */}
                <rect x={x0 + bw * 0.52} width={barW}
                  y={y(d.costs)} height={y(0) - y(d.costs)}
                  rx={2} className="fill-ink-muted" opacity={0.4} />
                <text x={x0 + bw / 2} y={H - 8} textAnchor="middle"
                  className={"fill-ink-muted text-[9px] " + (hover === i ? "font-bold" : "")}>
                  {monthLabel(d.month)}
                </text>
                {(d.estimate || d.future) && (
                  <text x={x0 + bw / 2} y={y(d.total) - 6} textAnchor="middle"
                    className="fill-ink-muted text-[8.5px] italic">
                    {d.future ? "forecast" : "estimate"}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        {hover !== null && data[hover] && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border border-line bg-card px-3 py-2 text-[12px] shadow-xl"
            style={{
              left: `${8 + (hover / data.length) * 86}%`,
              top: 50,
            }}
          >
            <div className="font-bold">
              {monthLabel(data[hover].month)}
              {data[hover].future ? " (forecast)"
                : data[hover].estimate ? " (estimate)" : ""}
            </div>
            <div className="mt-1 space-y-0.5 tabular-nums text-ink-muted">
              <div>Patreon{data[hover].payout !== null ? " (real payout)" : " (gross est.)"}:{" "}
                <b className="text-ink">{fmt(data[hover].future ? data[hover].total : data[hover].patreon)}</b></div>
              <div>Other income: <b className="text-ink">{fmt(data[hover].other)}</b></div>
              <div>Costs: <b className="text-ink">{fmt(data[hover].costs)}</b></div>
              <div>Net: <b className={data[hover].net >= 0 ? "text-ok" : "text-accent"}>{fmt(data[hover].net)}</b></div>
            </div>
          </div>
        )}
      </div>

      {/* YTD strip */}
      <div className="rounded-xl border border-line bg-card px-4 py-2.5 text-[12.5px] text-ink-muted shadow-sm">
        Year to date: <b className="text-ink">{fmt(ytdIn)}</b> in ·{" "}
        <b className="text-ink">{fmt(ytdEx)}</b> out.
        Months with an imported payout CSV show REAL net Patreon money;
        the rest estimate gross from the charge history (creators
        typically lose 11–15% to fees).
      </div>

      {/* income + cost items */}
      <div className="grid grid-cols-2 gap-3">
        {([["Other income (estimates)", "income"],
           ["Running costs", "expense"]] as const).map(([title, kind]) => (
          <ItemList key={kind} title={title}
            items={accounting.items.filter((i) => i.kind === kind)}
            onSave={(editId, label, amount, freq) => {
              if (editId) {
                setItems(accounting.items.map((x) => x.id === editId
                  ? { ...x, label, amount, freq,
                      ...(freq === "once" && !x.date
                        ? { date: new Date().toISOString().slice(0, 10) } : {}) }
                  : x), `Edit ${kind} item '${label}'`);
              } else {
                const id = kind[0] + Date.now().toString(36);
                setItems([...accounting.items, {
                  id, label, kind, amount, freq,
                  // one-offs land in the CURRENT month
                  ...(freq === "once"
                    ? { date: new Date().toISOString().slice(0, 10) } : {}),
                }], `Add ${kind} item '${label}'`);
              }
            }}
            onRemove={(id) => setItems(
              accounting.items.filter((x) => x.id !== id),
              `Remove ${kind} item`)} />
        ))}
      </div>
    </div>
  );
}

function ItemList({ title, items, onSave, onRemove }: {
  title: string; items: AcctItem[];
  onSave: (editId: string | null, label: string, amount: number,
    freq: AcctItem["freq"]) => void;
  onRemove: (id: string) => void;
}) {
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [freq, setFreq] = useState<AcctItem["freq"]>("monthly");
  const [editId, setEditId] = useState<string | null>(null);
  return (
    <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
      <div className="mb-2 text-[13px] font-bold">{title}</div>
      <div className="space-y-1">
        {items.map((it) => (
          <div key={it.id}
            onClick={() => {
              setEditId(it.id);
              setLabel(it.label);
              setAmount(String(it.amount));
              setFreq(it.freq);
            }}
            className={"group flex cursor-default items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] "
              + (editId === it.id ? "bg-accent-soft" : "hover:bg-shell")}>
            <span className="flex-1">{it.label}</span>
            <span className="tabular-nums">{"$" + it.amount.toLocaleString()}</span>
            <span className="w-14 text-[11.5px] text-ink-muted">
              {it.freq === "once" ? "one-off" : it.freq}
            </span>
            <button
              onClick={(e) => { e.stopPropagation(); onRemove(it.id); }}
              className="rounded px-1.5 text-[11px] text-ink-muted opacity-0 transition-opacity hover:bg-line group-hover:opacity-100"
            >
              remove
            </button>
          </div>
        ))}
        {!items.length && (
          <div className="px-2 py-1.5 text-[12.5px] text-ink-muted">
            Nothing yet — add the first one below.
          </div>
        )}
      </div>
      <div className="mt-2 flex items-center gap-2 border-t border-line/60 pt-2.5">
        <input
          value={label} onChange={(e) => setLabel(e.target.value)}
          placeholder="Label"
          className="min-w-0 flex-1 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px] outline-none focus:ring-2 focus:ring-accent/30"
        />
        <input
          value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
          placeholder="$" inputMode="decimal"
          className="w-20 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px] outline-none focus:ring-2 focus:ring-accent/30"
        />
        <select value={freq}
          onChange={(e) => setFreq(e.target.value as AcctItem["freq"])}
          className="rounded-lg border border-line bg-card px-1.5 py-1.5 text-[12px] outline-none">
          {(["monthly", "yearly", "once"] as const).map((f) => (
            <option key={f} value={f}>{f === "once" ? "one-off" : f}</option>
          ))}
        </select>
        <button
          onClick={() => {
            const n = parseFloat(amount);
            if (label.trim() && n > 0) {
              onSave(editId, label.trim(), n,
                freq === "once" ? "once" : freq);
              setLabel(""); setAmount(""); setEditId(null);
            }
          }}
          title={editId ? "Save changes" : "Add"}
          className="grid size-7 place-items-center rounded-lg bg-accent text-white hover:bg-accent-dark"
        >
          {editId ? <Check size={14} /> : <Plus size={14} />}
        </button>
        {editId && (
          <button
            onClick={() => { setEditId(null); setLabel(""); setAmount(""); }}
            className="rounded-lg border border-line px-2 py-1 text-[11.5px] text-ink-muted hover:bg-shell"
          >
            cancel
          </button>
        )}
      </div>
    </div>
  );
}
