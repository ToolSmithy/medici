import { Check, X } from "lucide-react";
import { useState } from "react";
import { tierMeta } from "../mock/data";
import type { Reward } from "../data/types";
import { useStore } from "../mock/store";
import { Checkbox } from "./ui";

const FREQS: Reward["freq"][] = ["Every month", "Every year paid for", "One time"];

export function RewardsPage() {
  const {
    rewards, tiers: allTiers, addReward, updateReward, deleteReward,
  } = useStore();
  const [selected, setSelected] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [freq, setFreq] = useState<Reward["freq"]>("Every month");
  const [tiers, setTiers] = useState<Set<string>>(new Set());
  const [active, setActive] = useState(true);

  const pick = (r: Reward) => {
    setSelected(r.id);
    setName(r.name);
    setFreq(r.freq);
    setTiers(new Set(r.tiers));
    setActive(r.active !== false);
  };

  const toggleTier = (t: string) =>
    setTiers((old) => {
      const next = new Set(old);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });

  const formReward = () => ({
    name: name.trim(), freq, tiers: [...tiers], active,
  });

  return (
    <div className="flex h-full gap-4 p-4">
      {/* editor panel */}
      <div className="w-72 shrink-0 space-y-4 self-start rounded-xl border border-line bg-card p-4 shadow-sm">
        <div className="text-[14px] font-bold">Add / edit reward</div>
        <label className="block">
          <div className="mb-1.5 text-[12px] font-medium text-ink-muted">
            Name (e.g. Monthly wallpaper)
          </div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full rounded-lg border border-line bg-card px-3 py-2 text-[13.5px] outline-none focus:ring-2 focus:ring-accent/30"
          />
        </label>
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-ink-muted">
            How often it's owed
          </div>
          <div className="space-y-1">
            {FREQS.map((f) => (
              <button
                key={f}
                onClick={() => setFreq(f)}
                className={
                  "block w-full rounded-lg border px-3 py-2 text-left text-[13px] transition-colors " +
                  (freq === f
                    ? "border-accent bg-accent-soft font-semibold text-accent"
                    : "border-line hover:bg-shell")
                }
              >
                {f}
              </button>
            ))}
          </div>
          <div className="mt-1.5 text-[11.5px] leading-snug text-ink-muted">
            "Every year paid for" = owed again after each full 12 months
            PAID (annual up-front counts as 12 months immediately).
          </div>
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-ink-muted">
            Which tier groups get it (none = all)
          </div>
          <div className="flex flex-wrap gap-1.5">
            {allTiers.filter((n) => n !== "Free").map((n) => {
              const t = tierMeta(n);
              const on = tiers.has(n);
              return (
                <button
                  key={n}
                  onClick={() => toggleTier(n)}
                  className={
                    "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-all " +
                    (on
                      ? "border-transparent " + t.chip
                      : "border-line text-ink-muted opacity-60 hover:opacity-100")
                  }
                >
                  <span className={"size-1.5 rounded-full " + t.dot} />
                  {n}
                </button>
              );
            })}
          </div>
        </div>
        <Checkbox
          label="Active (counts towards Fulfilment)"
          hint="Untick to keep the reward and its delivery records but leave it out of the ledger."
          on={active}
          onChange={setActive}
        />
        <div className="flex gap-2 pt-1">
          <button
            onClick={() => name.trim() && addReward(formReward())}
            className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-40"
            disabled={!name.trim()}
          >
            Add new
          </button>
          <button
            onClick={() => {
              if (selected && name.trim())
                updateReward({ id: selected, ...formReward() });
            }}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell disabled:opacity-40"
            disabled={!selected || !name.trim()}
          >
            Save changes
          </button>
          <div className="flex-1" />
          <button
            onClick={() => { if (selected) { deleteReward(selected); setSelected(null); } }}
            className="rounded-lg border border-accent/40 px-3 py-1.5 text-[12.5px] font-medium text-accent hover:bg-accent-soft disabled:opacity-40"
            disabled={!selected}
          >
            Delete
          </button>
        </div>
      </div>

      {/* reward list */}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-card shadow-sm">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-card text-left text-[11px] uppercase tracking-wide text-ink-muted">
              {["Reward", "How often", "Tier groups", "Active"].map((h) => (
                <th key={h} className="border-b border-line px-3 py-2.5 font-semibold first:pl-4">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rewards.map((r) => (
              <tr
                key={r.id}
                onClick={() => pick(r)}
                className={
                  "cursor-default transition-colors " +
                  (selected === r.id ? "bg-accent-soft" : "hover:bg-shell")
                }
              >
                <td className="border-b border-line/60 px-3 py-2.5 pl-4 font-medium">{r.name}</td>
                <td className="border-b border-line/60 px-3 py-2.5 text-ink-muted">{r.freq}</td>
                <td className="border-b border-line/60 px-3 py-2.5">
                  <span className="flex flex-wrap gap-1">
                    {(r.tiers.length ? r.tiers : ["All tiers"]).map((t) => (
                      <span key={t} className="rounded-full bg-shell px-2 py-0.5 text-[11.5px] font-medium text-ink-muted">
                        {t}
                      </span>
                    ))}
                  </span>
                </td>
                <td className="border-b border-line/60 px-3 py-2.5">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      updateReward({ ...r, active: r.active === false });
                    }}
                    title="Click to toggle"
                    className={r.active !== false
                      ? "text-ok" : "text-ink-muted/50"}
                  >
                    {r.active !== false
                      ? <Check size={14} strokeWidth={3} />
                      : <X size={14} strokeWidth={3} />}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
