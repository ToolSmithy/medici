import { useMemo, useState } from "react";
import {
  MEMBER_SERIES, MOVEMENT, NOTES, PERIODS, POSTS, slicePeriod,
  type ChartMarker, type Period,
} from "../mock/analytics";
import { dailySeries } from "../logic/analytics";
import { useStore } from "../mock/store";
import { StatCard, TrendChart } from "./TrendChart";

const EVENT_STYLE: Record<string, string> = {
  joined: "text-ok",
  upgraded: "text-ok",
  downgraded: "text-warn",
  cancelled: "text-accent",
  "payment declined": "text-warn",
};

const EVENT_LABELS: Record<string, string> = {
  pledge_start: "joined",
  pledge_delete: "cancelled",
  pledge_upgrade: "upgraded",
  pledge_downgrade: "downgraded",
};

export function ActivityPage() {
  const { act, patrons, analytics, settings, addChartNote } = useStore();
  const [period, setPeriod] = useState<Period>("Past year");
  const real = analytics.events.length > 0;
  // demo notes are throwaway; real notes persist with the history
  const [demoNotes, setDemoNotes] = useState<ChartMarker[]>(NOTES);
  const notes: ChartMarker[] = real
    ? (analytics.notes ?? []).map(([date, label]) =>
        ({ date, label, kind: "note" as const }))
    : demoNotes;

  const daily = useMemo(
    () => real
      ? dailySeries(patrons, analytics.events, analytics.campaignCurrency)
      : [],
    [real, patrons, analytics]);

  const series = useMemo(() => slicePeriod(
    real
      ? daily.map(([date, active]) => ({ date, value: active }))
      : MEMBER_SERIES,
    period), [real, daily, period]);

  const posts = useMemo<ChartMarker[]>(() => real
    ? [
        ...(settings.markerPosts
          ? analytics.posts.map(([date, title]) => ({
              date, label: `Post: '${title}'`, kind: "post" as const,
            })) : []),
        ...(settings.markerVideos
          ? analytics.socialPosts.map(([date, title]) => ({
              date, label: `YouTube: '${title}'`, kind: "post" as const,
            })) : []),
      ]
    : POSTS, [real, analytics, settings]);

  const first = series[0]?.value ?? 0;
  const last = series[series.length - 1]?.value ?? 0;

  // joins/cancels inside the visible window, straight from the events
  const { joins, cancels, atRisk, movement } = useMemo(() => {
    if (!real) {
      const j = Math.round((last - first) * 1.9 + 40);
      return { joins: j, cancels: j - (last - first), atRisk: 7, movement: MOVEMENT };
    }
    const from = series[0]?.date ?? "";
    let j = 0, c = 0;
    const lastCharge = new Map<string, string>(); // uid -> status
    for (const ev of analytics.events) {
      const d = ev[1].slice(0, 10);
      if (d >= from) {
        if (ev[2] === "pledge_start") j++;
        else if (ev[2] === "pledge_delete") c++;
      }
      if (ev[2] === "subscription") lastCharge.set(ev[0], ev[6] || "");
    }
    const byId = new Map(patrons.map((p) => [p.id, p]));
    let risk = 0;
    for (const [uid, st] of lastCharge) {
      const p = byId.get(`id:${uid}`);
      if (p && p.status === "Active patron" && st.toLowerCase() === "declined") risk++;
    }
    const mv = [...analytics.events]
      .filter((ev) => EVENT_LABELS[ev[2]])
      .sort((a, b) => (a[1] > b[1] ? -1 : 1))
      .slice(0, 8)
      .map((ev) => ({
        date: ev[1].slice(0, 10),
        name: byId.get(`id:${ev[0]}`)?.name ?? "(former member)",
        event: EVENT_LABELS[ev[2]] as (typeof MOVEMENT)[number]["event"],
        tier: ev[5] || "",
        amount: ev[3] ? `$${(ev[3] / 100).toFixed(2)}` : "",
      }));
    return { joins: j, cancels: c, atRisk: risk, movement: mv };
  }, [real, analytics, patrons, series, first, last]);

  /** V7 post impact: joins/cancels in the 3 days AFTER each post. */
  const postImpact = useMemo(() => {
    if (!real) return [];
    const within = (d: string, from: string, days: number) => {
      const t = new Date(d + "T12:00").getTime();
      const f = new Date(from + "T12:00").getTime();
      return t >= f && t <= f + days * 86400000;
    };
    return [...analytics.posts].slice(-8).reverse().map(([date, title, , url]) => {
      let j = 0, c = 0;
      for (const ev of analytics.events) {
        const d = ev[1].slice(0, 10);
        if (!within(d, date, 3)) continue;
        if (ev[2] === "pledge_start") j++;
        else if (ev[2] === "pledge_delete") c++;
      }
      return { date, title, url, joins: j, cancels: c };
    });
  }, [real, analytics]);

  /** Drop-off / pick-up: the last 30 days' biggest leavers and the
   *  returning patrons who came back. */
  const dropPick = useMemo(() => {
    if (!real) return { drops: [], picks: [] };
    const cutoff = new Date(Date.now() - 30 * 86400000)
      .toISOString().slice(0, 10);
    const byId = new Map(patrons.map((p) => [p.id, p]));
    const drops: { name: string; tier: string; lifetime: number; date: string }[] = [];
    const picks: { name: string; tier: string; lifetime: number; date: string }[] = [];
    for (const ev of analytics.events) {
      const d = ev[1].slice(0, 10);
      if (d < cutoff) continue;
      const p = byId.get(`id:${ev[0]}`);
      if (!p) continue;
      if (ev[2] === "pledge_delete") {
        drops.push({ name: p.name, tier: p.tier,
          lifetime: p.lifetime || 0, date: d });
      } else if (ev[2] === "pledge_start" && (p.lifetime || 0) > (p.pledge || 0)) {
        // more lifetime than one charge = they've paid before: a return
        picks.push({ name: p.name, tier: p.tier,
          lifetime: p.lifetime || 0, date: d });
      }
    }
    const top = (l: typeof drops) =>
      l.sort((a, b) => b.lifetime - a.lifetime).slice(0, 6);
    return { drops: top(drops), picks: top(picks) };
  }, [real, analytics, patrons]);

  return (
    <div className="flex h-full flex-col gap-3 overflow-y-auto p-4">
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
          Period:
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value as Period)}
            className="rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] text-ink outline-none"
          >
            {PERIODS.map((p) => <option key={p}>{p}</option>)}
          </select>
        </label>
        <span className="text-[12px] text-ink-muted">
          {real
            ? `Payment history: ${analytics.events.length.toLocaleString()} events · click the chart to pin a note`
            : "Demo data — link Patreon and download the payment history for the real thing"}
        </span>
      </div>

      <div className="grid grid-cols-5 gap-3">
        <StatCard label="Active paid members" value={last.toLocaleString()} sub="now" />
        <StatCard label={`Joins (${period.toLowerCase()})`} value={"+" + joins.toLocaleString()} tone="ok" />
        <StatCard label={`Cancels (${period.toLowerCase()})`} value={"−" + cancels.toLocaleString()} tone="bad" />
        <StatCard label="Net change" value={(last - first >= 0 ? "+" : "") + (last - first).toLocaleString()}
          tone={last - first >= 0 ? "ok" : "bad"} />
        <StatCard label="At risk now" value={atRisk.toLocaleString()} sub="active but last payment declined" />
      </div>

      <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
        <div className="mb-1 text-[13px] font-bold">Paid members</div>
        <TrendChart
          series={series}
          markers={[...posts, ...notes]}
          valueFmt={(v) => Math.round(v).toLocaleString()}
          onAddNote={(date, text) => {
            if (real) {
              addChartNote(date, text);     // persists with the history
            } else {
              setDemoNotes((ns) => [...ns, { date, label: text, kind: "note" }]);
              act("Pin chart note");
            }
          }}
        />
      </div>

      {real && postImpact.length > 0 && (
        <div className="rounded-xl border border-line bg-card shadow-sm">
          <div className="border-b border-line px-4 py-2.5 text-[13px] font-bold">
            Post impact
            <span className="ml-2 text-[11.5px] font-normal text-ink-muted">
              joins and cancellations in the 3 days after each post
            </span>
          </div>
          {postImpact.map((p) => (
            <div key={p.date + p.title} className="flex items-center gap-3 border-b border-line/60 px-4 py-2 text-[13px] last:border-0">
              <span className="w-20 tabular-nums text-[12px] text-ink-muted">
                {new Date(p.date + "T12:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
              </span>
              <a href={p.url.startsWith("http") ? p.url : `https://www.patreon.com${p.url}`}
                target="_blank" rel="noreferrer"
                className="min-w-0 flex-1 truncate font-medium hover:underline"
                title="click to open ↗">
                {p.title}
              </a>
              <span className="tabular-nums text-[12.5px] font-semibold text-ok">+{p.joins} joins</span>
              <span className="tabular-nums text-[12.5px] font-semibold text-accent">−{p.cancels} cancels</span>
            </div>
          ))}
        </div>
      )}

      {real && (dropPick.drops.length > 0 || dropPick.picks.length > 0) && (
        <div className="grid grid-cols-2 gap-3">
          {([["Drop-off (30 days, biggest first)", dropPick.drops, "text-accent"],
             ["Pick-up — returning patrons (30 days)", dropPick.picks, "text-ok"]] as const)
            .map(([title, list, cls]) => (
            <div key={title} className="rounded-xl border border-line bg-card shadow-sm">
              <div className="border-b border-line px-4 py-2.5 text-[13px] font-bold">{title}</div>
              {list.length === 0 && (
                <div className="px-4 py-3 text-[12.5px] text-ink-muted">Nobody — quiet month.</div>
              )}
              {list.map((r, i) => (
                <div key={i} className="flex items-center gap-3 border-b border-line/60 px-4 py-2 text-[13px] last:border-0">
                  <span className="w-16 tabular-nums text-[12px] text-ink-muted">
                    {new Date(r.date + "T12:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-medium">{r.name}</span>
                  <span className="text-[12px] text-ink-muted">{r.tier}</span>
                  <span className={"tabular-nums text-[12.5px] font-semibold " + cls}>
                    ${Math.round(r.lifetime).toLocaleString()} lifetime
                  </span>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-line bg-card shadow-sm">
        <div className="border-b border-line px-4 py-2.5 text-[13px] font-bold">
          Recent movement
        </div>
        {movement.map((m, i) => (
          <div key={i} className="flex items-center gap-3 border-b border-line/60 px-4 py-2 text-[13px] last:border-0">
            <span className="w-20 tabular-nums text-[12px] text-ink-muted">
              {new Date(m.date + "T12:00").toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
            </span>
            <span className="font-medium">{m.name}</span>
            <span className={"text-[12.5px] font-semibold " + EVENT_STYLE[m.event]}>
              {m.event}
            </span>
            <span className="text-[12.5px] text-ink-muted">{m.tier}</span>
            <div className="flex-1" />
            <span className="tabular-nums text-[12.5px] text-ink-muted">{m.amount}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
