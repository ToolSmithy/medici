import {
  Calendar as CalendarIcon, ChevronLeft, ChevronRight, Copy,
  Globe, Link as LinkIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  duration, EVENT_ZONES, fmtInZone as fmtInZoneBase, fmtTime12,
  instantFor, zoneLabel,
} from "../events/time";
import { localeFor } from "../lib/format";
import { tierMeta } from "../mock/data";
import { useStore } from "../mock/store";
import { Checkbox, CycleStepper, Opt } from "./ui";

const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
const MINUTES = ["00", "15", "30", "45"] as const;

type Ev = import("../data/types").EventDef;

const BLANK: Ev = {
  id: "", name: "", date: "", start: "19:00", end: "",
  zone: "", link: "", tiers: [],
};

function TimeRow({ hm, onChange }: { hm: string; onChange: (hm: string) => void }) {
  const [h, m] = hm.split(":").map(Number);
  const ap = h < 12 ? "am" : "pm";
  const set = (h12: number, mm: string, ampm: string) => {
    const h24 = (h12 % 12) + (ampm === "pm" ? 12 : 0);
    onChange(`${String(h24).padStart(2, "0")}:${mm}`);
  };
  const h12 = h % 12 || 12;
  const mm = String(m).padStart(2, "0");
  return (
    <div className="flex items-center gap-1.5">
      <CycleStepper values={HOURS} value={h12 as (typeof HOURS)[number]}
        onChange={(v) => set(v, mm, ap)} />
      <span className="font-bold">:</span>
      <CycleStepper values={MINUTES} value={mm as (typeof MINUTES)[number]}
        onChange={(v) => set(h12, v, ap)} />
      <button
        onClick={() => set(h12, mm, ap === "am" ? "pm" : "am")}
        className="w-10 rounded-md border border-line bg-card py-0.5 text-center text-[12.5px] font-semibold hover:bg-shell"
      >
        {ap}
      </button>
    </div>
  );
}

function CalendarPopover({ value, onPick, onClose }: {
  value: string; onPick: (iso: string) => void; onClose: () => void;
}) {
  const base = value ? new Date(value) : new Date();
  const [y, setY] = useState(base.getFullYear());
  const [mo, setMo] = useState(base.getMonth());
  const today = new Date();
  const first = new Date(y, mo, 1);
  const startPad = (first.getDay() + 6) % 7;     // Monday start
  const days = new Date(y, mo + 1, 0).getDate();
  const flip = (d: number) => {
    const m2 = mo + d;
    setY(y + Math.floor(m2 / 12) - (m2 < 0 ? 0 : 0) + (m2 > 11 ? 1 : m2 < 0 ? -1 : 0));
    setMo(((m2 % 12) + 12) % 12);
  };
  return (
    <div className="animate-modal-in absolute z-40 mt-1 w-60 rounded-xl border border-line bg-card p-2.5 shadow-2xl"
      onMouseLeave={onClose}>
      <div className="mb-1.5 flex items-center justify-between">
        <button onClick={() => flip(-1)} className="grid size-6 place-items-center rounded hover:bg-shell">
          <ChevronLeft size={14} />
        </button>
        <span className="text-[12.5px] font-semibold">
          {first.toLocaleString("en-AU", { month: "long" })} {y}
        </span>
        <button onClick={() => flip(1)} className="grid size-6 place-items-center rounded hover:bg-shell">
          <ChevronRight size={14} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center text-[10.5px] text-ink-muted">
        {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <span key={d}>{d}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-0.5">
        {Array.from({ length: startPad }).map((_, i) => <span key={"p" + i} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = i + 1;
          const iso = `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          const isToday = today.getFullYear() === y && today.getMonth() === mo && today.getDate() === d;
          const isSel = iso === value;
          return (
            <button
              key={d}
              onClick={() => { onPick(iso); onClose(); }}
              className={
                "grid size-7 place-items-center rounded-md text-[12px] transition-colors " +
                (isSel ? "bg-accent font-bold text-white"
                  : isToday ? "border border-accent text-accent"
                  : "hover:bg-shell")
              }
            >
              {d}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function EventsPage() {
  const { events, mutate, settings, tiers: allTiers } = useStore();
  const fmtInZone = (
    i: Date, z: string | undefined, o: Intl.DateTimeFormatOptions,
  ) => fmtInZoneBase(i, z, o, localeFor(settings.dateFormat));
  const [selected, setSelected] = useState<string | null>(
    events[0]?.id ?? null);
  const [form, setForm] = useState<Ev>(events[0] ?? BLANK);
  const [calOpen, setCalOpen] = useState(false);
  const [shareZones, setShareZones] = useState<Set<string>>(
    new Set(["Los Angeles", "New York", "London", "Berlin / Paris", "Sydney"]));
  const [copied, setCopied] = useState(false);
  const [, tick] = useState(0);

  // live "time there now" clock
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 20_000);
    return () => clearInterval(t);
  }, []);

  const patch = (c: Partial<Ev>) => setForm((f) => ({ ...f, ...c }));

  const pickEvent = (ev: Ev) => { setSelected(ev.id); setForm(ev); };

  const save = () => {
    if (!form.name.trim() || !form.date) return;
    if (selected && events.some((e) => e.id === selected)) {
      mutate(`Edit event '${form.name}'`, {
        events: events.map((e) =>
          (e.id === selected ? { ...form, id: selected } : e)),
      });
    } else {
      const id = "e" + (Math.max(0,
        ...events.map((e) => Number(e.id.slice(1)) || 0)) + 1);
      mutate(`Add event '${form.name}'`, {
        events: [...events, { ...form, id }],
      });
      setSelected(id);
    }
  };

  const addNew = () => {
    setSelected(null);
    setForm({ ...BLANK });
  };

  const now = new Date();
  const zoneNow = form.zone
    ? `${fmtInZone(now, form.zone, { hour: "numeric", minute: "2-digit" })} · ${fmtInZone(now, form.zone, { weekday: "short", day: "numeric", month: "short" })}`
    : `${fmtInZone(now, undefined, { hour: "numeric", minute: "2-digit" })} · this computer`;

  const shareText = useMemo(() => {
    const ev = events.find((e) => e.id === selected) ?? form;
    if (!ev.name || !ev.date) return "No event selected.";
    const start = instantFor(ev.date, ev.start, ev.zone);
    const lines = [
      `📅 ${ev.name}`,
      `🗓️ ${fmtInZone(start, ev.zone || undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}`,
      `🕒 ${fmtTime12(ev.start)}${ev.end ? ` – ${fmtTime12(ev.end)}` : ""} ${zoneLabel(start, ev.zone || undefined)}${ev.end ? ` · ${duration(ev.start, ev.end)}` : ""}`,
    ];
    if (ev.link) lines.push(`🔗 ${ev.link}`);
    if (ev.tiers.length) lines.push(`🎟️ For: ${ev.tiers.join(", ")}`);
    const zs = EVENT_ZONES.filter((z) => shareZones.has(z.label));
    if (zs.length) {
      lines.push("", "🌍 In your time zone:");
      for (const z of zs) {
        lines.push(`  • ${z.label}: ${fmtInZone(start, z.zone, { weekday: "short", day: "numeric", month: "short" })}, ${fmtInZone(start, z.zone, { hour: "numeric", minute: "2-digit" }).toLowerCase()}`);
      }
    }
    return lines.join("\n");
  }, [events, selected, form, shareZones, settings.dateFormat]);

  const sorted = [...events].sort((a, b) => a.date.localeCompare(b.date));
  const todayISO = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex h-full gap-4 p-4">
      {/* form */}
      <div className="w-80 shrink-0 space-y-3.5 overflow-y-auto rounded-xl border border-line bg-card p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-[14px] font-bold">Add / edit event</span>
          <button onClick={addNew}
            className="rounded-lg border border-line px-2.5 py-1 text-[12px] font-medium hover:bg-shell">
            + New
          </button>
        </div>
        <Opt label="Name">
          <input
            value={form.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="e.g. Live drawing stream"
            className="w-full rounded-lg border border-line bg-card px-3 py-2 text-[13.5px] outline-none focus:ring-2 focus:ring-accent/30"
          />
        </Opt>
        <Opt label="Event time zone">
          <select
            value={form.zone}
            onChange={(e) => patch({ zone: e.target.value })}
            className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
          >
            <option value="">This computer — {zoneLabel(now)}</option>
            {EVENT_ZONES.map((z) => (
              <option key={z.zone} value={z.zone}>{z.label}</option>
            ))}
          </select>
          <div className="mt-1 flex items-center gap-1 text-[11.5px] text-ink-muted">
            <Globe size={11} /> Time there now: {zoneNow}
          </div>
        </Opt>
        <Opt label="Date (click to pick)">
          <div className="relative">
            <button
              onClick={() => setCalOpen((o) => !o)}
              className="flex w-full items-center gap-2 rounded-lg border border-line bg-card px-3 py-2 text-left text-[13.5px] hover:bg-shell"
            >
              <CalendarIcon size={14} className="text-ink-muted" />
              {form.date
                ? fmtInZone(new Date(form.date + "T12:00"), undefined,
                    { weekday: "short", day: "numeric", month: "short", year: "numeric" })
                : <span className="text-ink-muted">Pick a day…</span>}
            </button>
            {calOpen && (
              <CalendarPopover
                value={form.date}
                onPick={(iso) => patch({ date: iso })}
                onClose={() => setCalOpen(false)}
              />
            )}
          </div>
        </Opt>
        <Opt label="Start time">
          <TimeRow hm={form.start} onChange={(hm) => patch({ start: hm })} />
        </Opt>
        <div>
          <Checkbox
            label={"End time" + (form.end && duration(form.start, form.end)
              ? ` — ${duration(form.start, form.end)}` : "")}
            on={!!form.end}
            onChange={(v) => patch({ end: v ? "21:00" : "" })}
          />
          {form.end && (
            <div className="mt-1.5">
              <TimeRow hm={form.end} onChange={(hm) => patch({ end: hm })} />
            </div>
          )}
        </div>
        <Opt label="Link (optional)">
          <input
            value={form.link}
            onChange={(e) => patch({ link: e.target.value })}
            className="w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-accent/30"
          />
        </Opt>
        <Opt label="Tiers invited (none = everyone)">
          <div className="flex flex-wrap gap-1.5">
            {allTiers.map((name) => {
              const t = tierMeta(name);
              const on = form.tiers.includes(name);
              return (
                <button
                  key={name}
                  onClick={() => patch({
                    tiers: on ? form.tiers.filter((x) => x !== name)
                              : [...form.tiers, name],
                  })}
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
        <div className="flex gap-2 pt-1">
          <button
            onClick={save}
            disabled={!form.name.trim() || !form.date}
            className="rounded-lg bg-accent px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark disabled:opacity-40"
          >
            {selected ? "Save changes" : "Add event"}
          </button>
          {selected && (
            <button
              onClick={() => {
                mutate("Delete event", {
                  events: events.filter((e) => e.id !== selected),
                });
                addNew();
              }}
              className="rounded-lg border border-accent/40 px-3 py-1.5 text-[12.5px] font-medium text-accent hover:bg-accent-soft"
            >
              Delete
            </button>
          )}
        </div>
      </div>

      {/* right: list + share */}
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-line bg-card shadow-sm">
          <table className="w-full border-separate border-spacing-0 text-[13px]">
            <thead className="sticky top-0 z-10">
              <tr className="bg-card text-left text-[11px] uppercase tracking-wide text-ink-muted">
                {["Date", "Event", "Time", "Tiers invited", "Link"].map((h) => (
                  <th key={h} className="border-b border-line px-3 py-2.5 font-semibold first:pl-4">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map((ev) => {
                const past = ev.date < todayISO;
                return (
                  <tr
                    key={ev.id}
                    onClick={() => pickEvent(ev)}
                    className={
                      "transition-colors " +
                      (selected === ev.id ? "bg-accent-soft" : "hover:bg-shell") +
                      (past ? " opacity-45" : "")
                    }
                  >
                    <td className="border-b border-line/60 px-3 py-2.5 pl-4 tabular-nums">
                      {fmtInZone(new Date(ev.date + "T12:00"), undefined,
                        { day: "numeric", month: "numeric", year: "2-digit" })}
                    </td>
                    <td className="border-b border-line/60 px-3 py-2.5 font-medium">{ev.name}</td>
                    <td className="border-b border-line/60 px-3 py-2.5 text-ink-muted">
                      {fmtTime12(ev.start)}
                      {ev.end ? ` – ${fmtTime12(ev.end)} (${duration(ev.start, ev.end)})` : ""}
                    </td>
                    <td className="border-b border-line/60 px-3 py-2.5 text-ink-muted">
                      {ev.tiers.length ? ev.tiers.join(", ") : "Everyone"}
                    </td>
                    <td className="border-b border-line/60 px-3 py-2.5">
                      {ev.link && (
                        <a href={ev.link} target="_blank" rel="noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="text-accent hover:underline">
                          <LinkIcon size={14} />
                        </a>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* share panel */}
        <div className="rounded-xl border border-line bg-card p-3.5 shadow-sm">
          <div className="mb-1.5 flex items-center">
            <span className="text-[13px] font-bold">Share with patrons</span>
            <div className="flex-1" />
            <button
              onClick={() => {
                navigator.clipboard?.writeText(shareText);
                setCopied(true);
                setTimeout(() => setCopied(false), 1200);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark"
            >
              <Copy size={13} /> {copied ? "Copied ✓" : "Copy text"}
            </button>
          </div>
          <div className="mb-2 flex flex-wrap gap-x-3 gap-y-1">
            {EVENT_ZONES.map((z) => (
              <Checkbox
                key={z.label}
                label={z.label}
                on={shareZones.has(z.label)}
                onChange={(v) =>
                  setShareZones((old) => {
                    const next = new Set(old);
                    if (v) next.add(z.label);
                    else next.delete(z.label);
                    return next;
                  })}
              />
            ))}
          </div>
          <pre className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-shell px-3 py-2 font-sans text-[12.5px] leading-relaxed">
            {shareText}
          </pre>
        </div>
      </div>
    </div>
  );
}
