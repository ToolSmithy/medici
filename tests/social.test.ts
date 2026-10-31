/** Offline tests for the YouTube socials layer: RSS parsing and
 *  channel-ref recognition (the shapes V7 ph_social_api handles). */
import { describe, expect, it } from "vitest";
import { isYoutube, parseYoutubeFeed } from "../src/api/social";

const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015"
      xmlns="http://www.w3.org/2005/Atom">
 <title>Channel uploads</title>
 <entry>
  <id>yt:video:abc123DEF45</id>
  <yt:videoId>abc123DEF45</yt:videoId>
  <title>Drawing a dragon &amp; a castle</title>
  <published>2026-10-02T09:30:00+00:00</published>
 </entry>
 <entry>
  <id>yt:video:xyz789GHI01</id>
  <yt:videoId>xyz789GHI01</yt:videoId>
  <title>Q&amp;A: &lt;secret&gt; project reveal</title>
  <published>2026-09-18T17:00:00+00:00</published>
 </entry>
 <entry>
  <yt:videoId>noDate11111</yt:videoId>
  <title>Entry without a date is skipped</title>
 </entry>
</feed>`;

describe("YouTube uploads feed", () => {
  it("parses entries into [date, title, videoId], oldest first", () => {
    expect(parseYoutubeFeed(FEED)).toEqual([
      ["2026-09-18", "Q&A: <secret> project reveal", "xyz789GHI01"],
      ["2026-10-02", "Drawing a dragon & a castle", "abc123DEF45"],
    ]);
  });

  it("recognises YouTube refs like V7", () => {
    expect(isYoutube("https://www.youtube.com/@somecreator")).toBe(true);
    expect(isYoutube("@somecreator")).toBe(true);
    expect(isYoutube("UCHu2KNu6TtJ0p4hpSW7Yv7Q")).toBe(true);
    expect(isYoutube("youtu.be/abc")).toBe(true);
    expect(isYoutube("https://twitch.tv/someone")).toBe(false);
  });
});
