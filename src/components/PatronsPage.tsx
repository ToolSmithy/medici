import { Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { tierMeta, type Tier } from "../mock/data";
import { fmtDate as fmtDateLib } from "../lib/format";
import { monthsPaid } from "../logic/core";
import { useStore } from "../mock/store";
import { Checkbox } from "./ui";

const fmtMoney = (n: number) =>
  "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });


const tenure = (iso: string) => {
  const yrs = Math.max(0, (Date.now() - new Date(iso).getTime()) / 3.156e10);
  return `${yrs.toFixed(1)} yrs`;
};

const STATUS_STYLE: Record<string, string> = {
  "Active patron": "text-ok",
  "Former patron": "text-ink-muted",
  "Free member": "text-sky-600 dark:text-sky-400",
};

export function PatronsPage({ onNote }: { onNote: (id: string) => void }) {
  const { patrons, tiers, settings } = useStore();
  const fmtDate = (iso: string) => fmtDateLib(iso, settings.dateFormat);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("All");
  const [pays, setPays] = useState("All");
  // inverted set: newly discovered tiers default to VISIBLE
  const [tiersOff, setTiersOff] = useState<Set<Tier>>(new Set(["Free"]));
  const [discordOnly, setDiscordOnly] = useState(false);
  const [hiddenOnly, setHiddenOnly] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const rows = useMemo(
    () =>
      patrons.filter((p) => {
        if (query && !(p.name + p.email + p.discord).toLowerCase().includes(query.toLowerCase())) return false;
        if (tiersOff.has(p.tier)) return false;
        if (status === "Active" && p.status !== "Active patron") return false;
        if (status === "Former" && p.status !== "Former patron") return false;
        if (status === "Free" && p.status !== "Free member") return false;
        if (pays !== "All" && p.pays !== pays) return false;
        if (discordOnly && !p.discord && !p.discordId) return false;
        if (hiddenOnly && !p.hideFromScroll) return false;
        return true;
      }),
    [patrons, query, status, pays, tiersOff, discordOnly, hiddenOnly],
  );

  const toggleTier = (t: Tier) =>
    setTiersOff((old) => {
      const next = new Set(old);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });

  return (
    <div className="flex h-full flex-col gap-3 p-4">
      {/* filter bar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative">
          <Search size={15} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search patrons…"
            className="w-60 rounded-lg border border-line bg-card py-1.5 pl-8 pr-3 text-[13px] outline-none transition-shadow placeholder:text-ink-muted focus:ring-2 focus:ring-accent/30"
          />
        </div>
        {(
          [
            ["Status", status, setStatus, ["All", "Active", "Former", "Free"]],
            ["Pays", pays, setPays, ["All", "Monthly", "Annual"]],
          ] as const
        ).map(([label, value, set, options]) => (
          <label key={label} className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
            {label}:
            <select
              value={value}
              onChange={(e) => set(e.target.value)}
              className="rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] text-ink outline-none focus:ring-2 focus:ring-accent/30"
            >
              {options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
        ))}
        <div className="mx-1 h-5 w-px bg-line" />
        {tiers.map((name) => {
          const t = tierMeta(name);
          const on = !tiersOff.has(name);
          return (
            <button
              key={name}
              onClick={() => toggleTier(name)}
              className={
                "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-medium transition-all " +
                (on
                  ? "border-transparent " + t.chip
                  : "border-line bg-card text-ink-muted opacity-60 hover:opacity-100")
              }
            >
              <span className={"size-1.5 rounded-full " + t.dot} />
              {name}
            </button>
          );
        })}
        <div className="mx-1 h-5 w-px bg-line" />
        <Checkbox label="Has Discord linked"
          on={discordOnly} onChange={setDiscordOnly} />
        <Checkbox label="Hidden from scroll only"
          on={hiddenOnly} onChange={setHiddenOnly} />
        <div className="flex-1" />
        <span className="text-[12.5px] text-ink-muted">
          Showing {rows.length} patrons
        </span>
      </div>

      {/* table */}
      <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-card shadow-sm">
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-card text-left text-[11px] uppercase tracking-wide text-ink-muted">
              {["Name", "Note", "Tier", "Status", "Pays", "Pledge", "Lifetime", "Months", "Patron since", "Discord", "Scroll"].map((h) => (
                <th key={h} className="border-b border-line px-3 py-2.5 font-semibold first:pl-4">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const meta = tierMeta(p.tier);
              const sel = selected === p.id;
              return (
                <tr
                  key={p.id}
                  onClick={() => setSelected(sel ? null : p.id)}
                  className={
                    "cursor-default transition-colors " +
                    (sel ? "bg-accent-soft" : "hover:bg-shell")
                  }
                >
                  <td className="border-b border-line/60 px-3 py-2 pl-4 font-medium">{p.name}</td>
                  <td className="border-b border-line/60 px-3 py-2">
                    <button
                      onClick={(e) => { e.stopPropagation(); onNote(p.id); }}
                      className="flex items-center gap-1 text-[12.5px]"
                    >
                      {p.noteIcon || p.noteShort ? (
                        <>
                          <span>{p.noteIcon}</span>
                          <span className="max-w-36 truncate text-ink-muted hover:underline">{p.noteShort}</span>
                        </>
                      ) : (
                        <span className="grid size-5 place-items-center rounded text-ink-muted/40 hover:bg-line hover:text-ink-muted">
                          <Plus size={13} />
                        </span>
                      )}
                    </button>
                  </td>
                  <td className="border-b border-line/60 px-3 py-2">
                    <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + meta.chip}>
                      {p.tier}
                    </span>
                  </td>
                  <td className={"border-b border-line/60 px-3 py-2 text-[12.5px] " + STATUS_STYLE[p.status]}>
                    {p.status}
                  </td>
                  <td className="border-b border-line/60 px-3 py-2 text-ink-muted">{p.pays}</td>
                  <td className="border-b border-line/60 px-3 py-2 tabular-nums">{fmtMoney(p.pledge)}</td>
                  <td className="border-b border-line/60 px-3 py-2 tabular-nums">{fmtMoney(p.lifetime)}</td>
                  <td className="border-b border-line/60 px-3 py-2 text-center tabular-nums">
                    {monthsPaid(p)}
                    {p.monthsAdjust ? "*" : ""}
                  </td>
                  <td className="border-b border-line/60 px-3 py-2 text-ink-muted">
                    {tenure(p.since)} · {fmtDate(p.since)}
                  </td>
                  <td className="border-b border-line/60 px-3 py-2 text-ink-muted">{p.discord}</td>
                  <td className="border-b border-line/60 px-3 py-2 text-center">
                    {p.hideFromScroll
                      ? <span className="text-[11px] text-ink-muted">hidden</span>
                      : p.status === "Active patron"
                        ? <span className="text-ok">âœ“</span> : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* footer actions */}
      <div className="flex items-center gap-2">
        {["Show / hide in scroll", "Set scroll name…", "Adjust months paid…"].map((label) => (
          <button
            key={label}
            className="rounded-lg border border-line bg-card px-3 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:border-ink-muted/40 hover:bg-shell"
          >
            {label}
          </button>
        ))}
        <div className="flex-1" />
        <span className="text-[12px] text-ink-muted">
          Months paid marked * have a manual adjustment.
        </span>
      </div>
    </div>
  );
}

