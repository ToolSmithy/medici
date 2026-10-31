import { Check, ClipboardCopy, RotateCcw, Sparkles } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Checkbox } from "./ui";
import { tierMeta, WORK_STATUSES } from "../mock/data";
import { type Patron, type Reward } from "../data/types";
import { computeLedger, monthsPaid } from "../logic/core";
import { useStore } from "../mock/store";

const fmtMoney = (n: number) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Row {
  key: string;
  due: number;
  delivered: number;
  dueLabel: string;
  nextPeriod: string;
  status: string;
  patron: Patron;
  reward: Reward;
  done: boolean;
  honoured: string;
  honouredMonthly: number;
}

export function FulfilmentPage({ onNote, onCleanup }: {
  onNote: (id: string) => void;
  onCleanup: () => void;
}) {
  const {
    patrons, rewards, deliveries, workStatus, analytics, honourGroups,
    settings, setStatus, deliver, undoDeliver, act,
  } = useStore();
  const [confirmAllOpen, setConfirmAllOpen] = useState(false);
  const hasHistory = analytics.events.length > 0;
  const [rewardFilter, setRewardFilter] = useState("All rewards");
  const [includeFormer, setIncludeFormer] = useState(false);
  const [honour, setHonour] = useState(false);
  const [showDelivered, setShowDelivered] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [picker, setPicker] = useState<{ key: string; x: number; y: number } | null>(null);
  const [copied, setCopied] = useState<{ x: number; y: number } | null>(null);
  const tableRef = useRef<HTMLDivElement>(null);

  const rows = useMemo<Row[]>(() => {
    const patronOf = new Map(patrons.map((p) => [p.id, p]));
    const rewardOf = new Map(rewards.map((r) => [r.id, r]));
    const computed = computeLedger(patrons, rewards, deliveries, {
      includeFormer,
      groupOverride: honour && hasHistory ? honourGroups : undefined,
    });
    const out: Row[] = [];
    for (const c of computed) {
      const reward = rewardOf.get(c.rewardId)!;
      if (rewardFilter !== "All rewards" && reward.name !== rewardFilter) continue;
      const done = c.delivered >= c.due;
      if (done && !showDelivered) continue;
      out.push({
        ...c,
        status: workStatus[c.key] ?? "",
        patron: patronOf.get(c.patronId)!,
        reward,
        done,
      });
    }
    return out;        // computeLedger already sorts undelivered-first
  }, [patrons, rewards, deliveries, workStatus, rewardFilter,
      includeFormer, showDelivered, honour, hasHistory, honourGroups]);

  const undelivered = rows.filter((r) => !r.done).length;

  const copyEmail = (e: React.MouseEvent, email: string) => {
    e.stopPropagation();
    navigator.clipboard?.writeText(email);
    setCopied({ x: e.clientX, y: e.clientY });
    setTimeout(() => setCopied(null), 900);
  };

  const openPicker = (e: React.MouseEvent, key: string) => {
    e.stopPropagation();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setSelected(key);
    setPicker({ key, x: rect.left, y: rect.bottom + 4 });
  };

  const deliverAll = () => {
    const todo = rows.filter((r) => !r.done);
    todo.forEach((r) => deliver(r.key, r.nextPeriod));
    act(`Deliver ${todo.length} reward(s)`);
  };

  const rowByKey = (key: string | null) =>
    key ? rows.find((r) => r.key === key) : undefined;

  return (
    <div className="flex h-full flex-col gap-3 p-4"
      onClick={() => { setPicker(null); setConfirmAllOpen(false); }}>
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
          Reward:
          <select
            value={rewardFilter}
            onChange={(e) => setRewardFilter(e.target.value)}
            className="rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] text-ink outline-none focus:ring-2 focus:ring-accent/30"
          >
            {["All rewards", ...rewards.map((r) => r.name)].map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </label>
        <Checkbox
          label="Include former patrons"
          hint="WHO is listed: also show people who have left — they must still meet the reward's own requirements."
          on={includeFormer}
          onChange={setIncludeFormer}
        />
        <Checkbox
          label="Honour highest tier held"
          hint={hasHistory
            ? "WHICH tier counts: the best tier each patron EVER held (from the payment history). The full-years-paid rule always still applies — this never hands out gifts early."
            : "Needs the payment history — download it from the Patreon popup (header chip) first."}
          on={honour && hasHistory}
          onChange={(v) => setHonour(v && hasHistory)}
        />
        <div className="flex-1" />
        <span className="text-[12.5px] text-ink-muted">
          {undelivered} undelivered · {rows.length} rows
        </span>
      </div>

      {/* table */}
      <div ref={tableRef} className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-card shadow-sm">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-card text-left text-[11px] uppercase tracking-wide text-ink-muted">
              {["Patron", "Note", "Email", "Tier", "Reward", "Due", "Delivered", "Status", "Months", "Lifetime"].map((h) => (
                <th key={h} className="border-b border-line px-3 py-2.5 font-semibold first:pl-4">
                  {h === "Email" ? (
                    <span className="flex items-center gap-1">Email <ClipboardCopy size={11} /></span>
                  ) : h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const { patron: p, reward, done } = row;
              const meta = tierMeta(p.tier);
              const sel = selected === row.key;
              const st = WORK_STATUSES.find((w) => w.name === row.status);
              return (
                <tr
                  key={row.key}
                  onClick={() => setSelected(sel ? null : row.key)}
                  className={
                    "transition-colors " + (sel ? "bg-accent-soft" : "hover:bg-shell")
                  }
                >
                  <td className="border-b border-line/60 px-3 py-2 pl-4 font-medium">{p.name}</td>
                  <td className="border-b border-line/60 px-3 py-2">
                    <button
                      onClick={(e) => { e.stopPropagation(); onNote(p.id); }}
                      className="flex items-center gap-1 text-[12.5px] hover:underline"
                    >
                      {p.noteIcon || p.noteShort ? (
                        <>
                          <span>{p.noteIcon}</span>
                          <span className="max-w-28 truncate text-ink-muted">{p.noteShort}</span>
                        </>
                      ) : (
                        <span className="text-ink-muted/40 hover:text-ink-muted">＋</span>
                      )}
                    </button>
                  </td>
                  <td
                    className="cursor-copy border-b border-line/60 px-3 py-2 text-[12.5px] text-ink-muted hover:text-ink"
                    onClick={(e) => copyEmail(e, p.email)}
                    title="Click to copy"
                  >
                    {p.email}
                  </td>
                  <td className="border-b border-line/60 px-3 py-2">
                    <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + meta.chip}>
                      {p.tier}
                    </span>
                    {row.honoured && (
                      <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] font-medium text-violet-500"
                        title={`Best tier ever held: ${row.honoured} — years accrue at $${row.honouredMonthly.toFixed(2)}/mo`}>
                        <Sparkles size={11} /> {row.honoured} ✦
                        {" "}(now: {p.status === "Former patron" ? "left" : p.tier})
                      </span>
                    )}
                  </td>
                  <td className="border-b border-line/60 px-3 py-2 text-ink-muted">{reward.name}</td>
                  <td className="border-b border-line/60 px-3 py-2 text-center tabular-nums">
                    {row.dueLabel}
                  </td>
                  <td className="border-b border-line/60 px-3 py-2 text-center tabular-nums">{row.delivered}</td>
                  <td className="border-b border-line/60 px-3 py-2">
                    {done ? (
                      <span className="flex items-center gap-1 text-[12px] font-semibold text-ok">
                        <Check size={13} strokeWidth={3} /> Delivered
                      </span>
                    ) : (
                      <button
                        onClick={(e) => openPicker(e, row.key)}
                        className={
                          "rounded-full px-2.5 py-1 text-[11.5px] font-semibold transition-all " +
                          (st ? st.chip : "border border-dashed border-line text-ink-muted hover:border-ink-muted")
                        }
                      >
                        {row.status || "set status"} ▾
                      </button>
                    )}
                  </td>
                  <td className="border-b border-line/60 px-3 py-2 text-center tabular-nums">{monthsPaid(p)}</td>
                  <td className="border-b border-line/60 px-3 py-2 tabular-nums">{fmtMoney(p.lifetime)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* footer actions */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => {
            const r = rowByKey(selected);
            if (r) deliver(r.key, r.nextPeriod);
          }}
          className="rounded-lg bg-ok px-3 py-1.5 text-[12.5px] font-semibold text-white hover:brightness-110 disabled:opacity-40"
          disabled={!selected}
        >
          Deliver one ✓
        </button>
        <button
          onClick={() => selected && undoDeliver(selected)}
          className="flex items-center gap-1 rounded-lg bg-warn px-3 py-1.5 text-[12.5px] font-semibold text-white hover:brightness-110 disabled:opacity-40"
          disabled={!selected}
        >
          <RotateCcw size={13} /> Undo one
        </button>
        <span className="relative">
          <button
            onClick={(e) => {
              e.stopPropagation();
              if (settings.confirmAll && undelivered > 0) {
                setConfirmAllOpen((v) => !v);
              } else {
                deliverAll();
              }
            }}
            className="rounded-lg border border-line bg-card px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell"
          >
            Deliver ALL shown undelivered
          </button>
          {confirmAllOpen && (
            <div onClick={(e) => e.stopPropagation()}
              className="animate-modal-in absolute bottom-9 left-0 z-50 w-60 rounded-xl border border-line bg-card p-3 text-[12.5px] shadow-2xl">
              <div className="mb-2">
                Mark all <b>{undelivered}</b> shown undelivered row(s) as
                delivered? Ctrl+Z undoes the lot.
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => { setConfirmAllOpen(false); deliverAll(); }}
                  className="rounded-lg bg-ok px-3 py-1 text-[12px] font-semibold text-white hover:brightness-110">
                  Deliver all
                </button>
                <button onClick={() => setConfirmAllOpen(false)}
                  className="rounded-lg border border-line px-3 py-1 text-[12px] font-medium hover:bg-shell">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </span>
        <Checkbox
          label="Show delivered"
          hint="Untick to hide FULLY delivered rows — anyone still owed something stays."
          on={showDelivered}
          onChange={setShowDelivered}
        />
        <button
          onClick={onCleanup}
          className="rounded-lg border border-line bg-card px-3 py-1.5 text-[12.5px] font-medium text-ink-muted hover:bg-shell"
        >
          Clean up over-deliveries…
        </button>
        <div className="flex-1" />
        <span className="text-[12px] text-ink-muted">
          Click a Status cell to set it. Undelivered rows sort first.
        </span>
      </div>

      {/* status picker popover */}
      {picker && (
        <div
          className="animate-modal-in fixed z-50 w-44 rounded-xl border border-line bg-card p-1.5 shadow-2xl"
          style={{ left: picker.x, top: picker.y }}
          onClick={(e) => e.stopPropagation()}
        >
          {WORK_STATUSES.map((w) => (
            <button
              key={w.name}
              onClick={() => { setStatus(picker.key, w.name); setPicker(null); }}
              className={"mb-1 block w-full rounded-lg px-3 py-1.5 text-center text-[12px] font-semibold " + w.chip}
            >
              {w.name}
            </button>
          ))}
          <button
            onClick={() => { setStatus(picker.key, ""); setPicker(null); }}
            className="mb-1 block w-full rounded-lg bg-shell px-3 py-1.5 text-center text-[12px] font-medium text-ink-muted hover:bg-line"
          >
            clear status
          </button>
          <div className="my-1 h-px bg-line" />
          <button
            onClick={() => {
              const r = rowByKey(picker.key);
              if (r) deliver(r.key, r.nextPeriod);
              setPicker(null);
            }}
            className="block w-full rounded-lg bg-ok px-3 py-1.5 text-center text-[12px] font-semibold text-white hover:brightness-110"
          >
            Deliver one ✓
          </button>
        </div>
      )}

      {/* copied toast */}
      {copied && (
        <div
          className="animate-fade-in pointer-events-none fixed z-50 rounded-md bg-ok px-2 py-1 text-[11px] font-semibold text-white"
          style={{ left: copied.x + 10, top: copied.y - 10 }}
        >
          Copied ✓
        </div>
      )}
    </div>
  );
}
