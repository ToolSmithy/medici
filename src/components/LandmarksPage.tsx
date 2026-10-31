import { PartyPopper, Trophy } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  acknowledgeLandmark, autoBaseline, computeLandmarks,
} from "../logic/landmarks";
import { tierMeta } from "../mock/data";
import { useStore } from "../mock/store";
import { Checkbox, Opt, Stepper } from "./ui";

type Rule = import("../data/types").LandmarkRule;

const TRIGGER_LABELS: Record<Rule["trigger"], string> = {
  anniversary: "Anniversary (from year N)",
  lifetime: "Lifetime total ≥ $",
  months: "Months paid ≥",
};

export function LandmarksPage() {
  const {
    patrons, tiers, landmarkRules: rules, landmarkAcks, landmarkSeen,
    baselineLandmarks, mutate,
  } = useStore();
  const [selectedRule, setSelectedRule] = useState<string | null>(null);
  const [trigger, setTrigger] = useState<Rule["trigger"]>("anniversary");
  const [value, setValue] = useState(2);
  const [name, setName] = useState("");
  const [warnDays, setWarnDays] = useState(30);
  const [ruleTiers, setRuleTiers] = useState<string[]>([]);
  const [action, setAction] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const hits = useMemo(
    () => computeLandmarks(patrons, rules, landmarkAcks),
    [patrons, rules, landmarkAcks]);

  // V7 self-healing: never-shown landmarks already long past are
  // acked silently (join-date drift) instead of flooding the list
  useEffect(() => {
    const change = autoBaseline(hits, landmarkSeen ?? {}, landmarkAcks);
    if (change) baselineLandmarks(change.seen, change.acks);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hits]);

  const patronOf = useMemo(
    () => new Map(patrons.map((p) => [p.id, p])), [patrons]);

  const pickRule = (r: Rule) => {
    setSelectedRule(r.id);
    setTrigger(r.trigger);
    setValue(r.value);
    setName(r.name ?? "");
    setWarnDays(r.warnDays ?? 30);
    setRuleTiers(r.tiers ?? []);
    setAction(r.action);
  };

  const saveRule = () => {
    if (!action.trim() && !name.trim()) return;
    const fields = {
      trigger, value, action: action.trim(), name: name.trim(),
      warnDays, tiers: ruleTiers,
    };
    if (selectedRule) {
      mutate("Edit landmark rule", {
        landmarkRules: rules.map((r) => r.id === selectedRule
          ? { ...r, ...fields } : r),
      });
    } else {
      const id = "l" + (Math.max(0,
        ...rules.map((r) => Number(r.id.slice(1)) || 0)) + 1);
      mutate("Add landmark rule", {
        landmarkRules: [...rules, { id, active: true, ...fields }],
      });
    }
  };

  return (
    <div className="flex h-full gap-4 p-4">
      {/* rules panel */}
      <div className="w-80 shrink-0 space-y-4 overflow-y-auto rounded-xl border border-line bg-card p-4 shadow-sm">
        <div className="text-[14px] font-bold">Your landmark rules</div>
        <div className="space-y-1.5">
          {rules.map((r) => (
            <div
              key={r.id}
              onClick={() => pickRule(r)}
              className={
                "flex cursor-default items-center gap-2 rounded-lg border px-3 py-2 text-[12.5px] transition-colors " +
                (selectedRule === r.id
                  ? "border-accent bg-accent-soft"
                  : "border-line hover:bg-shell")
              }
            >
              <Trophy size={13} className="shrink-0 text-ink-muted" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {r.name ||
                    `${TRIGGER_LABELS[r.trigger].replace(" (from year N)", "")} ${r.value}`}
                </div>
                <div className="truncate text-[11.5px] text-ink-muted">{r.action}</div>
              </div>
              <Checkbox label="" on={r.active}
                onChange={(v) => mutate(
                  v ? "Enable landmark rule" : "Disable landmark rule",
                  {
                    landmarkRules: rules.map((x) =>
                      (x.id === r.id ? { ...x, active: v } : x)),
                  })} />
            </div>
          ))}
        </div>
        <div className="h-px bg-line" />
        <Opt label="Name (e.g. 1-year print)">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="shown on each landmark row"
            className="w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-accent/30"
          />
        </Opt>
        <Opt label="Trigger">
          <select
            value={trigger}
            onChange={(e) => setTrigger(e.target.value as Rule["trigger"])}
            className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
          >
            {(Object.keys(TRIGGER_LABELS) as Rule["trigger"][]).map((t) => (
              <option key={t} value={t}>{TRIGGER_LABELS[t]}</option>
            ))}
          </select>
        </Opt>
        <Opt label="Value">
          <Stepper value={value} min={1} max={100000} width="w-16" onChange={setValue} />
        </Opt>
        {trigger === "anniversary" && (
          <Opt label="Warn days (show the date this early)">
            <Stepper value={warnDays} min={0} max={120} width="w-16"
              onChange={setWarnDays} />
          </Opt>
        )}
        <Opt label="Tiers it applies to (none ticked = all)">
          <div className="flex flex-wrap gap-1">
            {tiers.filter((t) => t !== "Free").map((t) => (
              <button key={t}
                onClick={() => setRuleTiers((cur) =>
                  cur.includes(t) ? cur.filter((x) => x !== t)
                    : [...cur, t])}
                className={"rounded-full px-2 py-0.5 text-[11px] font-semibold transition-all "
                  + tierMeta(t).chip
                  + (ruleTiers.includes(t) ? "" : " opacity-35")}>
                {t}
              </button>
            ))}
          </div>
        </Opt>
        <Opt label="Action / reminder (what you'll do)">
          <input
            value={action}
            onChange={(e) => setAction(e.target.value)}
            placeholder="e.g. 1-year print"
            className="w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-accent/30"
          />
        </Opt>
        <div className="flex gap-2">
          <button
            onClick={saveRule}
            disabled={!action.trim()}
            className="rounded-lg bg-accent px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-40"
          >
            {selectedRule ? "Save rule" : "Add rule"}
          </button>
          {selectedRule && (
            <button
              onClick={() => {
                mutate("Delete landmark rule", {
                  landmarkRules: rules.filter((r) => r.id !== selectedRule),
                });
                setSelectedRule(null);
              }}
              className="rounded-lg border border-accent/40 px-3 py-1.5 text-[12.5px] font-medium text-accent hover:bg-accent-soft"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {/* surfaced landmarks */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[12.5px] text-ink-muted">
            {hits.length} patrons have just hit a landmark — most notable first.
            Acknowledge once you've done the thanking.
          </span>
          <div className="flex-1" />
          <button
            onClick={() => {
              const hit = hits.find((h) => h.key === selected);
              if (hit) {
                // anniversary acks cover earlier years too (V7 rule)
                mutate("Acknowledge landmark", {
                  landmarkAcks:
                    acknowledgeLandmark(landmarkAcks, hit, rules),
                });
                setSelected(null);
              }
            }}
            disabled={!selected}
            className="flex items-center gap-1.5 rounded-lg bg-ok px-3 py-1.5 text-[12.5px] font-semibold text-white hover:brightness-110 disabled:opacity-40"
          >
            <PartyPopper size={14} /> Acknowledge selected
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-card shadow-sm">
          <table className="w-full border-separate border-spacing-0 text-[13px]">
            <thead className="sticky top-0 z-10">
              <tr className="bg-card text-left text-[11px] uppercase tracking-wide text-ink-muted">
                {["Patron", "Tier", "Landmark", "Action / reminder", "Detail"].map((h) => (
                  <th key={h} className="border-b border-line px-3 py-2.5 font-semibold first:pl-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {hits.map((h) => {
                const p = patronOf.get(h.patronId);
                return (
                  <tr
                    key={h.key}
                    onClick={() => setSelected(selected === h.key ? null : h.key)}
                    className={
                      "transition-colors " +
                      (selected === h.key ? "bg-accent-soft" : "hover:bg-shell")
                    }
                  >
                    <td className="border-b border-line/60 px-3 py-2 pl-4 font-medium">
                      {p?.name ?? "?"}
                    </td>
                    <td className="border-b border-line/60 px-3 py-2">
                      <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + tierMeta(p?.tier ?? "").chip}>
                        {p?.tier}
                      </span>
                    </td>
                    <td className="border-b border-line/60 px-3 py-2 font-medium text-accent">{h.label}</td>
                    <td className="border-b border-line/60 px-3 py-2">{h.action}</td>
                    <td className="border-b border-line/60 px-3 py-2 text-ink-muted">{h.detail}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
