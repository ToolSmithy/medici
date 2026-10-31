/** Event time helpers — V8 uses the browser's own Intl timezone
 *  database (no tzdata shipping, unlike V7). */

export const EVENT_ZONES: { label: string; zone: string }[] = [
  { label: "Los Angeles", zone: "America/Los_Angeles" },
  { label: "Denver", zone: "America/Denver" },
  { label: "Chicago", zone: "America/Chicago" },
  { label: "New York", zone: "America/New_York" },
  { label: "São Paulo", zone: "America/Sao_Paulo" },
  { label: "London", zone: "Europe/London" },
  { label: "Berlin / Paris", zone: "Europe/Berlin" },
  { label: "India", zone: "Asia/Kolkata" },
  { label: "Singapore", zone: "Asia/Singapore" },
  { label: "Tokyo", zone: "Asia/Tokyo" },
  { label: "Sydney", zone: "Australia/Sydney" },
  { label: "Auckland", zone: "Pacific/Auckland" },
  { label: "UTC", zone: "UTC" },
];

const wallParts = (d: Date, zone: string) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: zone, hour12: false,
    year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric",
  }).formatToParts(d);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), mo: get("month"), d: get("day"),
           h: get("hour") % 24, mi: get("minute") };
};

/** The instant at which `dateISO hm` happens ON THE WALL CLOCK of
 *  `zone` ("" = this computer). Two-pass inverse lookup. */
export function instantFor(dateISO: string, hm: string, zone: string): Date {
  const [y, mo, d] = dateISO.split("-").map(Number);
  const [h, mi] = hm.split(":").map(Number);
  if (!zone) return new Date(y, mo - 1, d, h, mi);
  let ts = Date.UTC(y, mo - 1, d, h, mi);
  for (let i = 0; i < 2; i++) {
    const got = wallParts(new Date(ts), zone);
    ts += Date.UTC(y, mo - 1, d, h, mi)
        - Date.UTC(got.y, got.mo - 1, got.d, got.h, got.mi);
  }
  return new Date(ts);
}

export function fmtInZone(
  instant: Date, zone: string | undefined,
  opts: Intl.DateTimeFormatOptions, locale = "en-AU",
) {
  return new Intl.DateTimeFormat(locale, {
    ...(zone ? { timeZone: zone } : {}), ...opts,
  }).format(instant);
}

/** 'AEST' / 'GMT+10' style label for a zone at an instant. */
export function zoneLabel(instant: Date, zone?: string) {
  const parts = new Intl.DateTimeFormat("en-AU", {
    ...(zone ? { timeZone: zone } : {}), timeZoneName: "short",
  }).formatToParts(instant);
  return parts.find((p) => p.type === "timeZoneName")?.value ?? "";
}

export function fmtTime12(hm: string) {
  const [h, m] = hm.split(":").map(Number);
  const ap = h < 12 ? "am" : "pm";
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${ap}`;
}

export function duration(start: string, end: string): string | null {
  if (!start || !end) return null;
  const [h1, m1] = start.split(":").map(Number);
  const [h2, m2] = end.split(":").map(Number);
  let mins = h2 * 60 + m2 - (h1 * 60 + m1);
  if (mins <= 0) mins += 24 * 60;        // past midnight
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h && m) return `${h} hr ${m} min`;
  if (h) return h === 1 ? "1 hr" : `${h} hrs`;
  return `${m} min`;
}
