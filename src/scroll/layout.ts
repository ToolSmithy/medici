/** Scroll layout engine — the first V7 logic ported to TS
 *  (ph_widgets: _measure_scroll_toks / _text_block_wrap_w /
 *  _text_block_flow / columns + group-band renderer). Pure layout:
 *  measures with a canvas context, returns positioned items that the
 *  preview canvas and the exporter both draw identically. */

export interface TierStyle {
  color?: string;
  bold?: boolean;
  italic?: boolean;
  size?: number;
  font?: string;
}

export interface ScrollStyle {
  mode: "Text block" | "Columns";
  bg: string;
  color: string;
  font: string;
  size: number;
  bold: boolean;
  italic: boolean;
  align: "Left" | "Centre" | "Right";
  ratio: number;        // 0 wide … 100 tall (Text block)
  columns: number;      // Columns mode
  rowGap: number;
  colGap: number;
  margin: number;
  caps: boolean;
  trim: boolean;
  trimLen: number;
  groupBand: boolean;   // grouped-to-top (Columns)
  tiers: Record<string, TierStyle>;
  allTiersSame: boolean;
}

export const DEFAULT_STYLE: ScrollStyle = {
  mode: "Columns", bg: "#17191f", color: "#ffffff",
  font: "Segoe UI", size: 44, bold: false, italic: false,
  align: "Centre", ratio: 50, columns: 3,
  rowGap: 16, colGap: 60, margin: 50,
  caps: false, trim: false, trimLen: 20,
  groupBand: false, tiers: {}, allTiersSame: true,
};

export interface Entry { name: string; group: string }

interface Token {
  text: string;
  group: string;
  font: string;      // full CSS font string
  color: string;
  w: number;
  h: number;
}

export interface LayoutItem {
  text: string;
  x: number;
  y: number;
  font: string;
  color: string;
}

export interface ScrollLayout {
  width: number;
  height: number;
  bg: string;
  items: LayoutItem[];
  rows: number;
}

const measureCtx = document.createElement("canvas").getContext("2d")!;

function cssFont(style: ScrollStyle, t: TierStyle): string {
  const size = t.size ?? style.size;
  const bold = t.bold ?? style.bold;
  const italic = t.italic ?? style.italic;
  const family = t.font ?? style.font;
  return `${italic ? "italic " : ""}${bold ? "700 " : "400 "}${size}px "${family}"`;
}

export function trimName(name: string, style: ScrollStyle): string {
  if (style.trim && name.length > style.trimLen) {
    return name.slice(0, Math.max(1, style.trimLen - 1)).trimEnd() + "…";
  }
  return name;
}

function measure(entries: Entry[], style: ScrollStyle) {
  const toks: Token[] = entries.map(({ name, group }) => {
    const t = style.allTiersSame ? {} : (style.tiers[group] ?? {});
    const font = cssFont(style, t);
    measureCtx.font = font;
    const text = trimName(style.caps ? name.toUpperCase() : name, style);
    const m = measureCtx.measureText(text);
    const size = t.size ?? style.size;
    return {
      text, group, font,
      color: t.color ?? style.color,
      w: m.width,
      h: size * 1.3,
    };
  });
  measureCtx.font = cssFont(style, {});
  const sepW = measureCtx.measureText(",  ").width;
  const commaW = measureCtx.measureText(",").width;
  return { toks, sepW, commaW };
}

/* ---- Text block ---- */

function wrapWidth(toks: Token[], sepW: number, ratio01: number) {
  const wMin = Math.max(...toks.map((t) => t.w)) + 2;
  const wMax = toks.reduce((a, t) => a + t.w, 0) + sepW * (toks.length - 1) + 2;
  // geometric interpolation so the slider feels even
  return Math.max(wMin, wMax * Math.pow(wMin / wMax, ratio01));
}

function flow(toks: Token[], sepW: number, commaW: number, wrapW: number) {
  const lines: { toks: Token[]; w: number }[] = [];
  let cur: Token[] = [];
  let curW = 0;
  for (const t of toks) {
    const add = cur.length ? sepW + t.w : t.w;
    if (cur.length && curW + add > wrapW) {
      lines.push({ toks: cur, w: curW + commaW });
      cur = [t];
      curW = t.w;
    } else {
      cur.push(t);
      curW += add;
    }
  }
  if (cur.length) lines.push({ toks: cur, w: curW });
  return lines;
}

export function textBlockRows(entries: Entry[], style: ScrollStyle, ratio?: number) {
  const { toks, sepW, commaW } = measure(entries, style);
  if (!toks.length) return 0;
  const r = Math.max(0, Math.min(100, ratio ?? style.ratio)) / 100;
  return flow(toks, sepW, commaW, wrapWidth(toks, sepW, r)).length;
}

export function ratioForRows(entries: Entry[], style: ScrollStyle, target: number) {
  for (let r = 0; r <= 100; r++) {
    if (textBlockRows(entries, style, r) >= Math.max(1, target)) return r;
  }
  return 100;
}

/* ---- the layout ---- */

export function layoutScroll(entries: Entry[], style: ScrollStyle): ScrollLayout {
  const { toks, sepW, commaW } = measure(entries, style);
  const { margin, rowGap, colGap, bg } = style;
  if (!toks.length) {
    return { width: 400, height: 200, bg, items: [], rows: 0 };
  }

  if (style.mode === "Text block") {
    const r = Math.max(0, Math.min(100, style.ratio)) / 100;
    const wrapW = wrapWidth(toks, sepW, r);
    const lines = flow(toks, sepW, commaW, wrapW);
    const lineHs = lines.map((l) => Math.max(...l.toks.map((t) => t.h)));
    const W = wrapW + 2 * margin;
    const H = lineHs.reduce((a, b) => a + b, 0) + rowGap * (lines.length - 1) + 2 * margin;
    const items: LayoutItem[] = [];
    const last = toks[toks.length - 1];
    let y = margin;
    lines.forEach((line, i) => {
      let x = style.align === "Centre" ? margin + (wrapW - line.w) / 2
        : style.align === "Right" ? margin + wrapW - line.w
        : margin;
      for (const t of line.toks) {
        items.push({ text: t.text, x, y, font: t.font, color: t.color });
        x += t.w;
        if (t !== last) {
          items.push({ text: ",", x, y, font: cssFont(style, {}), color: t.color });
          x += sepW;
        }
      }
      y += lineHs[i] + rowGap;
    });
    return { width: Math.ceil(W), height: Math.ceil(H), bg, items, rows: lines.length };
  }

  /* Columns — optionally banded per tier group */
  const n = toks.length;
  let cols = Math.max(1, Math.min(n, style.columns));
  let colLists: Token[][];
  if (style.groupBand) {
    colLists = Array.from({ length: cols }, () => []);
    let i = 0;
    while (i < n) {
      const g = toks[i].group;
      const band: Token[] = [];
      while (i < n && toks[i].group === g) band.push(toks[i++]);
      const rowsB = Math.ceil(band.length / cols);
      const blank: Token = { ...band[0], text: "", w: 0 };
      for (let c = 0; c < cols; c++) {
        const seg = band.slice(c * rowsB, (c + 1) * rowsB);
        colLists[c].push(...seg, ...Array(rowsB - seg.length).fill(blank));
      }
    }
  } else {
    const rows = Math.ceil(n / cols);
    cols = Math.ceil(n / rows);
    colLists = Array.from({ length: cols }, (_, c) =>
      toks.slice(c * rows, (c + 1) * rows));
  }
  const rows = Math.max(...colLists.map((c) => c.length));
  const lh = Math.max(...toks.map((t) => t.h));
  const colWs = colLists.map((c) =>
    c.length ? Math.max(...c.map((t) => t.w)) : 0);
  const W = colWs.reduce((a, b) => a + b, 0) + colGap * (cols - 1) + 2 * margin;
  const H = rows * lh + rowGap * (rows - 1) + 2 * margin;
  const items: LayoutItem[] = [];
  let x0 = margin;
  colLists.forEach((colToks, c) => {
    colToks.forEach((t, rIdx) => {
      if (!t.text) return;
      const x = style.align === "Centre" ? x0 + (colWs[c] - t.w) / 2
        : style.align === "Right" ? x0 + colWs[c] - t.w
        : x0;
      items.push({
        text: t.text, x, y: margin + rIdx * (lh + rowGap),
        font: t.font, color: t.color,
      });
    });
    x0 += colWs[c] + colGap;
  });
  return { width: Math.ceil(W), height: Math.ceil(H), bg, items, rows };
}

export function drawScroll(ctx: CanvasRenderingContext2D, layout: ScrollLayout, scale = 1) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.fillStyle = layout.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.textBaseline = "top";
  for (const it of layout.items) {
    ctx.font = it.font;
    ctx.fillStyle = it.color;
    ctx.fillText(it.text, it.x, it.y);
  }
  ctx.restore();
}
