import { ArrowRight, ExternalLink, Ticket } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { fmtDate } from "../lib/format";
import { tierMeta, type Tier } from "../mock/data";
import { useStore } from "../mock/store";
import { Checkbox, Opt, Stepper } from "./ui";

interface Reveal {
  phase: "flick" | "landed";
  flickName: string;
  winner: { id: string; name: string; tier: Tier };
}

const CONFETTI_COLORS = ["#d92d31", "#f2b84b", "#2e9e63", "#3b82f6", "#a855f7"];

/** Is a pick back in the pool under the picker's return rule? */
function returnedFlags(picker: {
  picked: { date: string }[]; resetMode: string; resetValue: number;
}): boolean[] {
  return picker.picked.map((entry, i) => {
    if (picker.resetMode === "days") {
      const days = (Date.now() - new Date(entry.date).getTime()) / 86400000;
      return days >= picker.resetValue;
    }
    // "picks": returned once resetValue NEWER picks exist (list is
    // newest-first)
    return i >= picker.resetValue;
  });
}

export function PickerPage() {
  const { patrons, tiers: allTiers, pickers, mutate, settings } = useStore();
  const picker = pickers[0];
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const timers = useRef<number[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const patchPicker = (
    changes: Partial<typeof picker>, desc?: string, coalesce = true,
  ) => mutate(desc ?? `Configure picker '${picker.name}'`, {
    pickers: pickers.map((p, i) => (i === 0 ? { ...p, ...changes } : p)),
  }, coalesce);

  const groups = picker?.groups ?? [];
  const weights = picker?.weights ?? {};
  const flags = useMemo(
    () => (picker ? returnedFlags(picker) : []), [picker]);

  const pool = useMemo(() => {
    if (!picker) return [];
    const activePickCounts = new Map<string, number>();
    picker.picked.forEach((entry, i) => {
      if (!flags[i]) {
        const k = entry.patronId || entry.name;
        activePickCounts.set(k, (activePickCounts.get(k) ?? 0) + 1);
      }
    });
    return patrons
      .filter((p) =>
        groups.includes(p.tier) &&
        // free members must be poolable — "active" here only excludes
        // formers, never the free tier
        (!picker.activeOnly || p.status !== "Former patron") &&
        ((activePickCounts.get(p.id) ?? 0)
          + (activePickCounts.get(p.name) ?? 0)) < picker.winLimit)
      .map((p) => ({
        id: p.id,
        name: p.name,
        tier: p.tier,
        tickets: Math.max(0, Math.min(99999, weights[p.tier] ?? 1)),
      }))
      .filter((e) => e.tickets > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [picker, patrons, groups, weights, flags]);

  const totalTickets = pool.reduce((a, e) => a + e.tickets, 0);

  const toggleGroup = (t: Tier) => {
    const on = groups.includes(t);
    patchPicker({
      groups: on ? groups.filter((g) => g !== t) : [...groups, t],
      weights: t in weights ? weights : { ...weights, [t]: 1 },
    });
  };

  const doPick = () => {
    if (!pool.length || reveal) return;
    // the real pick happens up front; the flicking is pure theatre
    let roll = Math.random() * totalTickets;
    let winner = pool[0];
    for (const e of pool) {
      roll -= e.tickets;
      if (roll <= 0) { winner = e; break; }
    }
    const flickPool = pool.map((e) => e.name);
    setReveal({ phase: "flick", flickName: flickPool[0], winner });
    let delay = 60;
    let elapsed = 0;
    const schedule = () => {
      if (elapsed > 1500) {
        timers.current.push(window.setTimeout(() => {
          setReveal((r) => r && { ...r, phase: "landed" });
          patchPicker({
            picked: [{
              patronId: winner.id, name: winner.name,
              tier: winner.tier,
              date: new Date().toISOString().slice(0, 10),
              note: "",
            }, ...picker.picked],
          }, `Pick from '${picker.name}' (${winner.name})`, false);
        }, delay));
        return;
      }
      timers.current.push(window.setTimeout(() => {
        setReveal((r) =>
          r && r.phase === "flick"
            ? { ...r, flickName: flickPool[Math.floor(Math.random() * flickPool.length)] }
            : r);
        delay *= 1.18;
        elapsed += delay;
        schedule();
      }, delay));
    };
    schedule();
  };

  const visiblePicked = (picker?.picked ?? [])
    .map((p, i) => ({ ...p, returned: flags[i] }))
    .filter((p) => picker.showReturned || !p.returned);

  if (!picker) return null;

  return (
    <div className="flex h-full flex-col p-4">
      <div className="flex min-h-0 flex-1 gap-4">
        {/* config */}
        <div className="w-72 shrink-0 space-y-4 overflow-y-auto rounded-xl border border-line bg-card p-4 shadow-sm">
          <div className="text-[14px] font-bold">{picker.name}</div>
          <Opt label="Tier groups in this pool">
            <div className="flex flex-wrap gap-1.5">
              {allTiers.map((name) => {
                const t = tierMeta(name);
                const on = groups.includes(name);
                return (
                  <button
                    key={name}
                    onClick={() => toggleGroup(name)}
                    className={
                      "rounded-full border px-2.5 py-1 text-[12px] font-medium transition-all " +
                      (on ? "border-transparent " + t.chip
                          : "border-line text-ink-muted opacity-60 hover:opacity-100")
                    }
                  >
                    {name}
                  </button>
                );
              })}
            </div>
          </Opt>
          <Checkbox
            label="Active patrons only"
            hint="Excludes former patrons. Free members stay poolable — giveaways need free entry."
            on={picker.activeOnly}
            onChange={(v) => patchPicker({ activeOnly: v })}
          />
          <Opt label="Tickets per member">
            <div className="space-y-2">
              {groups.map((g) => {
                const w = Math.max(0, weights[g] ?? 1);
                const chance = totalTickets && w
                  ? ` · ${((100 * w) / totalTickets).toFixed(1)}% each`
                  : !w ? " · out" : "";
                return (
                  <div key={g} className="flex items-center justify-between gap-2 text-[12.5px]">
                    <span className="w-14">{g}:</span>
                    <Stepper
                      value={w} min={0} max={99999} width="w-14"
                      onChange={(v) =>
                        patchPicker({ weights: { ...weights, [g]: v } })}
                    />
                    <span className="flex-1 text-[11.5px] text-ink-muted">
                      <Ticket size={11} className="inline" />{chance}
                    </span>
                  </div>
                );
              })}
            </div>
          </Opt>
          <Opt label="Max active picks each">
            <Stepper value={picker.winLimit} min={1} max={99}
              onChange={(v) => patchPicker({ winLimit: v })} />
          </Opt>
          <Opt label="Return to pool after">
            <div className="flex items-center gap-2">
              <Stepper value={picker.resetValue} min={1} max={999}
                onChange={(v) => patchPicker({ resetValue: v })} />
              <div className="flex overflow-hidden rounded-lg border border-line">
                {(["days", "picks"] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => patchPicker({ resetMode: m })}
                    className={
                      "px-2.5 py-1 text-[12px] font-medium transition-colors " +
                      (picker.resetMode === m
                        ? "bg-accent text-white"
                        : "bg-card text-ink-muted hover:bg-shell")
                    }
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
          </Opt>
          <Checkbox label="Show returned names (faded)"
            on={picker.showReturned}
            onChange={(v) => patchPicker({ showReturned: v })} />
        </div>

        {/* pool */}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <button
            onClick={doPick}
            disabled={!pool.length}
            className="flex items-center justify-center gap-2 rounded-xl bg-accent py-3 text-[15px] font-bold text-white shadow-sm transition-all hover:bg-accent-dark disabled:opacity-40"
          >
            Pick a name <ArrowRight size={17} />
          </button>
          <div className="text-[12.5px] text-ink-muted">
            {pool.length} names in the pool · {totalTickets.toLocaleString()} tickets
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line bg-card shadow-sm">
            {pool.map((e) => (
              <div
                key={e.name}
                className="flex items-center gap-2 border-b border-line/60 px-3.5 py-2 text-[13px] last:border-0"
              >
                <span className="font-medium">{e.name}</span>
                <span className={"rounded-full px-2 py-0.5 text-[10.5px] font-semibold " + tierMeta(e.tier).chip}>
                  {e.tier}
                </span>
                <div className="flex-1" />
                {e.tickets > 1 && (
                  <span className="flex items-center gap-1 text-[11.5px] text-ink-muted">
                    {e.tickets} <Ticket size={11} />
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* picked history */}
        <div className="flex w-80 shrink-0 flex-col gap-2">
          <div className="text-[13px] font-bold">Picked</div>
          <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-line bg-card shadow-sm">
            {visiblePicked.map((p, i) => (
              <div
                key={i}
                className={
                  "border-b border-line/60 px-3.5 py-2.5 last:border-0 " +
                  (p.returned ? "opacity-45" : "")
                }
              >
                <div className="flex items-center gap-2 text-[13px]">
                  <span className="font-semibold">{p.name}</span>
                  <span className={"rounded-full px-2 py-0.5 text-[10.5px] font-semibold " + tierMeta(p.tier).chip}>
                    {p.tier}
                  </span>
                  <div className="flex-1" />
                  <span className="text-[11.5px] text-ink-muted">
                    {fmtDate(p.date, settings.dateFormat)}
                  </span>
                </div>
                <div className="mt-0.5 text-[12px] text-ink-muted">
                  {p.note || (p.returned ? "returned to the pool" : "add a note…")}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="pt-2 text-[11.5px] text-ink-muted">
        Medici only picks names — prize giveaways need free entry, and promised
        tier benefits must reach every member.{" "}
        <a
          href="https://www.patreon.com/policy/benefit-guidelines"
          target="_blank" rel="noreferrer"
          className="inline-flex items-center gap-0.5 underline hover:text-ink"
        >
          Patreon's rules <ExternalLink size={10} />
        </a>
      </div>

      {/* reveal overlay */}
      {reveal && (
        <div className="animate-fade-in absolute inset-0 z-50 grid place-items-center overflow-hidden bg-ink/60">
          {reveal.phase === "landed" &&
            Array.from({ length: 36 }, (_, i) => (
              <span
                key={i}
                className="confetti-piece"
                style={{
                  left: `${8 + Math.random() * 84}%`,
                  background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                  animationDelay: `${Math.random() * 180}ms`,
                }}
              />
            ))}
          <div className="text-center">
            {reveal.phase === "flick" ? (
              <div className="text-[26px] font-semibold text-white/50">
                {reveal.flickName}
              </div>
            ) : (
              <>
                <div className="animate-landed text-[44px] font-extrabold text-emerald-400 drop-shadow-lg">
                  {reveal.winner.name}
                </div>
                <div className="mt-1 text-[15px] text-white/80">
                  {reveal.winner.tier} · picked
                </div>
                <div className="mt-6 flex justify-center gap-3">
                  <button
                    onClick={() => { setReveal(null); setTimeout(doPick, 50); }}
                    className="rounded-lg bg-warn px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110"
                  >
                    Pick another
                  </button>
                  <button
                    onClick={() => setReveal(null)}
                    className="rounded-lg bg-ok px-5 py-2 text-[13px] font-bold text-white hover:brightness-110"
                  >
                    Done
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
