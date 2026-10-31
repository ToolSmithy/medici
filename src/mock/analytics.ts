/** Invented analytics series for UI building: ~14 months of daily
 *  paid-member counts with visible post-driven bumps, matching
 *  revenue, a posts list, chart notes, and a movement feed. */

export interface SeriesPoint { date: string; value: number }
export interface ChartMarker { date: string; label: string; kind: "post" | "note" }

const DAYS = 420;
const end = new Date("2026-10-14");

const iso = (d: Date) => d.toISOString().slice(0, 10);

export const POSTS: ChartMarker[] = [
  { date: "2025-11-20", label: "Post: 'Huge studio tour + new tiers'", kind: "post" },
  { date: "2026-02-14", label: "Post: 'Valentine art pack (free)'", kind: "post" },
  { date: "2026-05-02", label: "Post: 'Course launch announcement'", kind: "post" },
  { date: "2026-08-19", label: "Post: 'Behind the scenes: big project'", kind: "post" },
];

export const NOTES: ChartMarker[] = [
  { date: "2026-03-07", label: "Price change on Silver", kind: "note" },
  { date: "2026-06-24", label: "Convention week — shout-outs", kind: "note" },
];

function bump(t: number, at: number, height: number, decay: number) {
  return t < at ? 0 : height * Math.exp(-(t - at) / decay);
}

export const MEMBER_SERIES: SeriesPoint[] = Array.from({ length: DAYS }, (_, i) => {
  const d = new Date(end);
  d.setDate(d.getDate() - (DAYS - 1 - i));
  const t = i;
  let v = 860
    + t * 0.55                                   // slow organic growth
    + 26 * Math.sin(t / 29)                      // monthly billing wobble
    + bump(t, 65, 90, 120)                       // studio tour post
    + bump(t, 151, 45, 70)                       // valentine pack
    + bump(t, 229, 130, 160)                     // course launch
    + bump(t, 338, 60, 90);                      // behind the scenes
  v += 12 * Math.sin(t / 3.7) * Math.sin(t / 13.1);  // daily noise
  return { date: iso(d), value: Math.round(v) };
});

export const REVENUE_SERIES: SeriesPoint[] = MEMBER_SERIES.map((p, i) => ({
  date: p.date,
  value: Math.round(p.value * (6.1 + 0.4 * Math.sin(i / 47)) * 100) / 100,
}));

export type Movement = {
  date: string; name: string; event: "joined" | "cancelled" | "upgraded" | "payment declined";
  tier: string; amount: string;
};

export const MOVEMENT: Movement[] = [
  { date: "2026-10-14", name: "Rosa Tanaka", event: "joined", tier: "Silver", amount: "$10.00" },
  { date: "2026-10-13", name: "sketchy88", event: "joined", tier: "Bronze", amount: "$3.00" },
  { date: "2026-10-13", name: "Umar Petrov", event: "payment declined", tier: "Gold", amount: "$25.00" },
  { date: "2026-10-12", name: "Vera Holt", event: "upgraded", tier: "Bronze → Gold", amount: "$25.00" },
  { date: "2026-10-11", name: "chroma14", event: "cancelled", tier: "Silver", amount: "$10.00" },
  { date: "2026-10-10", name: "Wes Byrne", event: "joined", tier: "Legend", amount: "$100.00" },
  { date: "2026-10-09", name: "Iris Fontaine", event: "cancelled", tier: "Bronze", amount: "$3.00" },
  { date: "2026-10-08", name: "Pavel Marsh", event: "joined", tier: "Silver", amount: "$10.00" },
];

export const PERIODS = ["Past 30 days", "Past 90 days", "Past year", "All time"] as const;
export type Period = (typeof PERIODS)[number];

export function slicePeriod<T extends { date: string }>(series: T[], period: Period): T[] {
  const days = period === "Past 30 days" ? 30
    : period === "Past 90 days" ? 90
    : period === "Past year" ? 365 : series.length;
  return series.slice(-days);
}
