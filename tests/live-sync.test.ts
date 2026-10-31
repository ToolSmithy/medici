/** LIVE Patreon sync check — hits the real API with the migrated
 *  credentials, so it only runs when explicitly asked:
 *    RUN_LIVE=1 npx vitest run tests/live-sync.test.ts
 *  Token rotations are persisted back to the connections file
 *  immediately (losing one strands the connection). No member names
 *  are printed. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fetchMembers, type PatreonConfig } from "../src/api/patreon";

const CONN = join(process.env.APPDATA ?? "", "com.toolsmithy.medici",
  "medici-connections.json");
const ready = process.env.RUN_LIVE === "1" && existsSync(CONN);

describe.skipIf(!ready)("live Patreon sync", () => {
  it("fetches the whole campaign with the migrated credentials", async () => {
    const file = JSON.parse(readFileSync(CONN, "utf-8")) as
      { patreon: PatreonConfig };
    const persist = (c: PatreonConfig) => {
      file.patreon = c;
      writeFileSync(CONN, JSON.stringify(file, null, 1));
    };
    let pages = 0;
    const rows = await fetchMembers(file.patreon, persist, (n) => {
      pages++;
      if (pages % 10 === 0) console.log(`  …${n} members so far`);
    });
    const free = rows.filter((r) => r.status === "Free member").length;
    const active = rows.filter((r) => r.status === "Active patron").length;
    const tiers = [...new Set(rows.map((r) => r.tier))];
    console.log(`LIVE: ${rows.length} members · ${active} active paid · ` +
      `${free} free · tiers: ${tiers.join(", ")}`);
    expect(rows.length).toBeGreaterThan(1000);
    expect(active).toBeGreaterThan(100);
  }, 300_000);
});
