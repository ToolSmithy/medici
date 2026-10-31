import { useMemo, useState } from "react";
import {
  NOTES, PERIODS, POSTS, REVENUE_SERIES, slicePeriod, type ChartMarker,
  type Period,
} from "../mock/analytics";
import { dailySeries, fx } from "../logic/analytics";
import { isAnnual } from "../logic/core";
import { tierMeta } from "../mock/data";
import { useStore } from "../mock/store";
import { StatCard, TrendChart } from "./TrendChart";

const fmt$ = (v: number) =>
  "$" + Math.round(v).toLocaleString("en-US");

export function RevenuePage() {
  const { patrons, analytics, settings } = useStore();
  const [period, setPeriod] = useState<Period>("Past year");
  const real = analytics.events.length > 0;

  const daily = useMemo(
    () => real
      ? dailySeries(patrons, analytics.events, analytics.campaignCurrency)
      : [],
    [real, patrons, analytics]);

  const series = useMemo(() => slicePeriod(
    real
      ? daily.map(([date, , mrr]) => ({ date, value: mrr }))
      : REVENUE_SERIES,
    period), [real, daily, period]);

  const markers = useMemo<ChartMarker[]>(() => real
    ? [
        ...(settings.markerPosts
          ? analytics.posts.map(([date, title]) => ({
              date, label: `Post: '${title}'`, kind: "post" as const,
            })) : []),
        ...(settings.markerVideos
          ? analytics.socialPosts.map(([date, title]) => ({
              date, label: `YouTube: '${title}'`, kind: "post" as const,
            })) : []),
        ...(analytics.notes ?? []).map(([date, label]) =>
          ({ date, label, kind: "note" as const })),
      ]
    : [...POSTS, ...NOTES], [real, analytics, settings]);

  const last = series[series.length - 1]?.value ?? 0;

  // charges that actually went through in the last 30 days
  const collected30 = useMemo(() => {
    if (!real) return last * 0.93;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 30);
    const from = cutoff.toISOString().slice(0, 10);
    let cents = 0;
    for (const ev of analytics.events) {
      if (ev[2] === "subscription" && (ev[6] || "").toLowerCase() === "paid"
          && ev[1].slice(0, 10) >= from) {
        cents += fx(ev[3] || 0, ev[4], analytics.campaignCurrency);
      }
    }
    return cents / 100;
  }, [real, analytics, last]);

  const tierRows = useMemo(() => {
    const active = patrons.filter((p) => p.status === "Active patron");
    const monthly = (p: (typeof active)[number]) =>
      (p.pledge || 0) / (isAnnual(p) ? 12 : 1);
    const totalValue = active.reduce((a, p) => a + monthly(p), 0);
    const tiers = [...new Set(active.map((p) => p.tier))]
      .filter((t) => t !== "Free");
    return tiers.map((name) => {
      const members = active.filter((p) => p.tier === name);
      const value = members.reduce((a, p) => a + monthly(p), 0);
      const life = members.reduce((a, p) => a + p.lifetime, 0);
      return {
        name,
        chip: tierMeta(name).chip,
        members: members.length,
        pctMembers: active.length ? (100 * members.length) / active.length : 0,
        value,
        pctValue: totalValue ? (100 * value) / totalValue : 0,
        avg: members.length ? value / members.length : 0,
        avgLife: members.length ? life / members.length : 0,
      };
    }).sort((a, b) => b.value - a.value);
  }, [patrons]);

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
          Gross pledge values (approx; mixed currencies at rough rates) —
          import payout CSVs on Accounting for real net.
        </span>
      </div>

      <div className="grid grid-cols-5 gap-3">
        <StatCard label="Monthly value (gross)" value={fmt$(last)} sub="now" />
        <StatCard label="Collected (30d)" value={fmt$(collected30)} sub="charges that went through" />
        <StatCard label="Average per patron"
          value={"$" + (() => {
            const m = tierRows.reduce((a, r) => a + r.members, 0);
            const v = tierRows.reduce((a, r) => a + r.value, 0);
            return (m ? v / m : 0).toFixed(2);
          })()}
          sub="monthly value / active" />
        <StatCard label="Average lifetime"
          value={"$" + (() => {
            const m = tierRows.reduce((a, r) => a + r.members, 0);
            const v = tierRows.reduce((a, r) => a + r.avgLife * r.members, 0);
            return Math.round(m ? v / m : 0).toLocaleString();
          })()}
          sub="current paid members" />
        <StatCard label="Top tier by value"
          value={tierRows[0]?.name ?? "—"}
          sub={fmt$(tierRows[0]?.value ?? 0) + "/mo from " + (tierRows[0]?.members ?? 0) + " members"} />
      </div>

      <div className="rounded-xl border border-line bg-card p-4 shadow-sm">
        <div className="mb-1 text-[13px] font-bold">Monthly pledge value (gross)</div>
        <TrendChart
          series={series}
          markers={markers}
          valueFmt={fmt$}
        />
      </div>

      <div className="rounded-xl border border-line bg-card shadow-sm">
        <div className="border-b border-line px-4 py-2.5 text-[13px] font-bold">
          Tier breakdown
        </div>
        <table className="w-full border-separate border-spacing-0 text-[13px]">
          <thead>
            <tr className="text-left text-[11px] uppercase tracking-wide text-ink-muted">
              {["Tier", "Members", "% of members", "Monthly value", "% of value", "Avg / patron", "Avg lifetime"].map((h) => (
                <th key={h} className="border-b border-line px-4 py-2 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tierRows.map((r) => (
              <tr key={r.name} className="hover:bg-shell">
                <td className="border-b border-line/60 px-4 py-2">
                  <span className={"rounded-full px-2 py-0.5 text-[11.5px] font-semibold " + r.chip}>
                    {r.name}
                  </span>
                </td>
                <td className="border-b border-line/60 px-4 py-2 tabular-nums">{r.members}</td>
                <td className="border-b border-line/60 px-4 py-2 tabular-nums text-ink-muted">
                  <span className="mr-2 inline-block h-1.5 w-20 overflow-hidden rounded-full bg-line align-middle">
                    <span className="block h-full rounded-full bg-accent/60"
                      style={{ width: `${r.pctMembers}%` }} />
                  </span>
                  {r.pctMembers.toFixed(1)}%
                </td>
                <td className="border-b border-line/60 px-4 py-2 tabular-nums">{fmt$(r.value)}</td>
                <td className="border-b border-line/60 px-4 py-2 tabular-nums text-ink-muted">
                  <span className="mr-2 inline-block h-1.5 w-20 overflow-hidden rounded-full bg-line align-middle">
                    <span className="block h-full rounded-full bg-accent"
                      style={{ width: `${r.pctValue}%` }} />
                  </span>
                  {r.pctValue.toFixed(1)}%
                </td>
                <td className="border-b border-line/60 px-4 py-2 tabular-nums">${r.avg.toFixed(2)}</td>
                <td className="border-b border-line/60 px-4 py-2 tabular-nums">${r.avgLife.toFixed(0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
