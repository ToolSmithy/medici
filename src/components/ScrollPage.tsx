import {
  AlignCenter, AlignLeft, AlignRight, Bold, Download, Italic,
  ZoomIn, ZoomOut,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useToast } from "./toast";
import { Checkbox, Opt, Stepper } from "./ui";
import { tierMeta, type Tier } from "../mock/data";
import { useStore } from "../mock/store";
import {
  DEFAULT_STYLE, drawScroll, layoutScroll, ratioForRows,
  type Entry, type ScrollStyle,
} from "../scroll/layout";

const FONTS = ["Segoe UI", "Georgia", "Times New Roman", "Courier New",
  "Trebuchet MS", "Impact", "Comic Sans MS"];

const SORTS = ["Name A–Z", "By tier (highest first)",
  "By tier (grouped to top)", "Pledge (highest first)",
  "Longest patron first"] as const;
type Sort = (typeof SORTS)[number];

export function ScrollPage() {
  const { patrons, tiers: allTiers, scrolls, mutate, act } = useStore();
  const [current, setCurrent] = useState(0);
  const [newName, setNewName] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit
  const [copied, setCopied] = useState(false);
  const [presets, setPresets] = useState<Record<string, ScrollStyle>>(() => {
    try { return JSON.parse(localStorage.getItem("scrollPresets") ?? "{}"); }
    catch { return {}; }
  });
  const [presetName, setPresetName] = useState("");
  const toast = useToast();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const holderRef = useRef<HTMLDivElement>(null);
  const [fitScale, setFitScale] = useState(1);

  const scroll = scrolls[Math.min(current, Math.max(0, scrolls.length - 1))];
  const style = scroll?.style ?? DEFAULT_STYLE;

  const patch = (changes: Partial<typeof scroll>, desc?: string) => {
    mutate(desc ?? `Edit scroll '${scroll.name}'`, {
      scrolls: scrolls.map((s, i) =>
        (i === current ? { ...s, ...changes } : s)),
    }, true);
  };
  const patchStyle = (changes: Partial<ScrollStyle>) =>
    patch({ style: { ...style, ...changes } },
      `Style scroll '${scroll?.name}'`);

  const createScroll = (name: string) => {
    mutate(`New scroll '${name}'`, {
      scrolls: [...scrolls, {
        name, groups: [], sort: "Name A–Z", activeOnly: true,
        style: { ...DEFAULT_STYLE },
      }],
    });
    setCurrent(scrolls.length);
    setNewName(null);
  };

  const entries = useMemo<Entry[]>(() => {
    if (!scroll) return [];
    const tierRank = (t: Tier) => {
      const i = allTiers.indexOf(t);
      return i < 0 ? allTiers.length : i;
    };
    let list = patrons.filter(
      (p) =>
        !p.hideFromScroll &&
        (!scroll.groups.length || scroll.groups.includes(p.tier)) &&
        (!scroll.activeOnly || p.status === "Active patron"));
    const byName = (a: typeof list[0], b: typeof list[0]) =>
      a.name.localeCompare(b.name);
    if (scroll.sort === "Name A–Z") list = [...list].sort(byName);
    else if (scroll.sort.startsWith("By tier"))
      list = [...list].sort((a, b) => tierRank(a.tier) - tierRank(b.tier) || byName(a, b));
    else if (scroll.sort.startsWith("Pledge"))
      list = [...list].sort((a, b) => b.pledge - a.pledge || byName(a, b));
    else list = [...list].sort((a, b) => a.since.localeCompare(b.since) || byName(a, b));
    return list.map((p) => ({
      name: p.scrollName || p.name, group: p.tier,
    }));
  }, [patrons, allTiers, scroll]);

  const layout = useMemo(
    () => layoutScroll(entries, {
      ...style,
      groupBand: style.mode === "Columns"
        && scroll?.sort === "By tier (grouped to top)",
    }),
    [entries, style, scroll]);

  /* fit scale follows the holder size */
  useEffect(() => {
    const el = holderRef.current;
    if (!el) return;
    const update = () =>
      setFitScale(Math.min(
        (el.clientWidth - 24) / layout.width,
        (el.clientHeight - 24) / layout.height,
        1));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout.width, layout.height]);

  const scale = zoom ?? fitScale;

  /* draw */
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.max(1, Math.round(layout.width * scale * dpr));
    cv.height = Math.max(1, Math.round(layout.height * scale * dpr));
    cv.style.width = `${layout.width * scale}px`;
    cv.style.height = `${layout.height * scale}px`;
    const ctx = cv.getContext("2d")!;
    drawScroll(ctx, layout, scale * dpr);
  }, [layout, scale]);

  /* wheel zoom (non-passive so we can preventDefault) */
  useEffect(() => {
    const el = holderRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setZoom((z) => {
        const cur = z ?? fitScale;
        const next = cur * (e.deltaY < 0 ? 1.15 : 1 / 1.15);
        return Math.max(0.03, Math.min(4, next));
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [fitScale]);

  const exportImage = () => {
    const cv = document.createElement("canvas");
    cv.width = layout.width;
    cv.height = layout.height;
    drawScroll(cv.getContext("2d")!, layout, 1);
    cv.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `${scroll.name}.jpg`;
      a.click();
      URL.revokeObjectURL(a.href);
    }, "image/jpeg", 0.92);
    act(`Export scroll '${scroll.name}'`);
  };

  const copyText = () => {
    const sep = style.mode === "Text block" ? ",  " : "\n";
    navigator.clipboard?.writeText(entries.map((e) => e.name).join(sep));
    setCopied(true);
    setTimeout(() => setCopied(false), 1200);
  };

  const toggleGroup = (t: Tier) =>
    patch({
      groups: scroll.groups.includes(t)
        ? scroll.groups.filter((g) => g !== t)
        : [...scroll.groups, t],
    });

  if (!scroll) {
    return (
      <div className="grid h-full place-items-center p-4">
        <div className="w-80 rounded-xl border border-line bg-card p-5 text-center shadow-sm">
          <div className="text-[14px] font-bold">No scrolls yet</div>
          <p className="mt-1.5 text-[12.5px] text-ink-muted">
            A scroll is a saved credit list — tick which tiers belong
            in it, style it, export it.
          </p>
          <input
            value={newName ?? ""}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && newName?.trim()
              && createScroll(newName.trim())}
            placeholder="Name your first scroll…"
            className="mt-3 w-full rounded-lg border border-line bg-card px-3 py-2 text-[13px] outline-none focus:ring-2 focus:ring-accent/30"
          />
          <button
            onClick={() => newName?.trim() && createScroll(newName.trim())}
            className="mt-2 w-full rounded-lg bg-accent py-2 text-[13px] font-semibold text-white hover:bg-accent-dark"
          >
            Create scroll
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full gap-4 p-4">
      {/* options panel */}
      <div className="w-72 shrink-0 space-y-4 overflow-y-auto rounded-xl border border-line bg-card p-4 shadow-sm">
        <div className="text-[14px] font-bold">Scroll options</div>
        <Opt label="Saved scrolls">
          <select
            value={current}
            onChange={(e) => { setCurrent(Number(e.target.value)); setZoom(null); }}
            className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
          >
            {scrolls.map((s, i) => (
              <option key={s.name + i} value={i}>{s.name}</option>
            ))}
          </select>
          {newName === null ? (
            <div className="mt-1.5 flex gap-1.5">
              <button
                onClick={() => setNewName("")}
                className="flex-1 rounded-lg border border-line px-2 py-1 text-[12px] font-medium hover:bg-shell"
              >
                + New scroll
              </button>
              <button
                onClick={() => {
                  mutate(`Delete scroll '${scroll.name}'`, {
                    scrolls: scrolls.filter((_, i) => i !== current),
                  });
                  setCurrent(0);
                }}
                className="rounded-lg border border-accent/40 px-2 py-1 text-[12px] font-medium text-accent hover:bg-accent-soft"
              >
                Delete
              </button>
            </div>
          ) : (
            <div className="mt-1.5 flex gap-1.5">
              <input
                autoFocus
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && newName.trim()) createScroll(newName.trim());
                  if (e.key === "Escape") setNewName(null);
                }}
                placeholder="Scroll name"
                className="min-w-0 flex-1 rounded-lg border border-line bg-card px-2 py-1 text-[12px] outline-none focus:ring-2 focus:ring-accent/30"
              />
              <button
                onClick={() => newName.trim() && createScroll(newName.trim())}
                className="rounded-lg bg-accent px-2.5 py-1 text-[12px] font-semibold text-white hover:bg-accent-dark"
              >
                Add
              </button>
            </div>
          )}
        </Opt>
        <Opt label="Tier groups in this scroll (none = all)">
          <div className="flex flex-wrap gap-1.5">
            {allTiers.map((name) => {
              const t = tierMeta(name);
              const on = scroll.groups.includes(name);
              return (
                <button
                  key={name}
                  onClick={() => toggleGroup(name)}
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
        <div className="flex flex-wrap gap-x-4 gap-y-2 text-[12.5px]">
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={scroll.activeOnly}
              onChange={(e) => patch({ activeOnly: e.target.checked })}
              className="accent-accent"
            />
            Active only
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={style.caps}
              onChange={(e) => patchStyle({ caps: e.target.checked })}
              className="accent-accent"
            />
            ALL CAPS
          </label>
          <label className="flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={style.trim}
              onChange={(e) => patchStyle({ trim: e.target.checked })}
              className="accent-accent"
            />
            Cut long names at
            <Stepper value={style.trimLen} min={4} max={60}
              onChange={(v) => patchStyle({ trimLen: v })} />
          </label>
        </div>
        <Opt label="Sort">
          <select
            value={scroll.sort}
            onChange={(e) => patch({ sort: e.target.value as Sort })}
            className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
          >
            {SORTS.map((s) => <option key={s}>{s}</option>)}
          </select>
        </Opt>
        <Opt label="Layout">
          <div className="flex overflow-hidden rounded-lg border border-line">
            {(["Text block", "Columns"] as const).map((m) => (
              <button
                key={m}
                onClick={() => patchStyle({ mode: m })}
                className={
                  "flex-1 px-3 py-1.5 text-[12.5px] font-medium transition-colors " +
                  (style.mode === m
                    ? "bg-accent text-white"
                    : "bg-card text-ink-muted hover:bg-shell")
                }
              >
                {m}
              </button>
            ))}
          </div>
        </Opt>
        {style.mode === "Text block" ? (
          <Opt label={`Wide ↔ Tall (${layout.rows} rows)`}>
            <div className="flex items-center gap-2">
              <input
                type="range" min={0} max={100} value={style.ratio}
                onChange={(e) => patchStyle({ ratio: Number(e.target.value) })}
                className="flex-1 accent-accent"
              />
              <Stepper
                value={layout.rows} min={1} max={999}
                onChange={(v) => patchStyle({ ratio: ratioForRows(entries, style, v) })}
              />
            </div>
          </Opt>
        ) : (
          <Opt label="Columns">
            <Stepper value={style.columns} min={1} max={20}
              onChange={(v) => patchStyle({ columns: v })} />
          </Opt>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Opt label="Background">
            <input
              type="color" value={style.bg}
              onChange={(e) => patchStyle({ bg: e.target.value })}
              className="h-8 w-full cursor-pointer rounded-lg border border-line bg-card"
            />
          </Opt>
          <Opt label="Text colour">
            <input
              type="color" value={style.color}
              onChange={(e) => patchStyle({ color: e.target.value })}
              className="h-8 w-full cursor-pointer rounded-lg border border-line bg-card"
            />
          </Opt>
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-3">
          <Opt label="Font">
            <select
              value={style.font}
              onChange={(e) => patchStyle({ font: e.target.value })}
              className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
            >
              {FONTS.map((f) => <option key={f}>{f}</option>)}
            </select>
          </Opt>
          <Opt label="Size">
            <Stepper value={style.size} min={10} max={200}
              onChange={(v) => patchStyle({ size: v })} />
          </Opt>
        </div>
        <div className="flex items-center gap-1.5">
          {[
            { icon: Bold, on: style.bold, set: () => patchStyle({ bold: !style.bold }) },
            { icon: Italic, on: style.italic, set: () => patchStyle({ italic: !style.italic }) },
          ].map(({ icon: Icon, on, set }, i) => (
            <button
              key={i}
              onClick={set}
              className={
                "grid size-8 place-items-center rounded-lg border transition-colors " +
                (on ? "border-accent bg-accent-soft text-accent" : "border-line hover:bg-shell")
              }
            >
              <Icon size={15} />
            </button>
          ))}
          <div className="mx-1 h-5 w-px bg-line" />
          {[
            { icon: AlignLeft, v: "Left" as const },
            { icon: AlignCenter, v: "Centre" as const },
            { icon: AlignRight, v: "Right" as const },
          ].map(({ icon: Icon, v }) => (
            <button
              key={v}
              onClick={() => patchStyle({ align: v })}
              className={
                "grid size-8 place-items-center rounded-lg border transition-colors " +
                (style.align === v
                  ? "border-accent bg-accent-soft text-accent"
                  : "border-line hover:bg-shell")
              }
            >
              <Icon size={15} />
            </button>
          ))}
        </div>
        <Opt label="Spacing (px)">
          <div className="space-y-2 text-[12.5px]">
            {([["Rows", "rowGap"], ["Columns", "colGap"], ["Edges", "margin"]] as const).map(
              ([label, key]) => (
                <div key={key} className="flex items-center justify-between">
                  <span className="text-ink-muted">{label}</span>
                  <Stepper value={style[key]} onChange={(v) => patchStyle({ [key]: v })} />
                </div>
              ))}
          </div>
        </Opt>

        <Checkbox label="All tiers styled the same"
          on={style.allTiersSame}
          onChange={(v) => patchStyle({ allTiersSame: v })} />
        {!style.allTiersSame && (
          <div className="space-y-2.5 rounded-lg border border-line bg-shell/60 p-2.5">
            {scroll.groups.map((g) => {
              const t = style.tiers[g] ?? {};
              const patchTier = (c: Partial<typeof t>) =>
                patchStyle({ tiers: { ...style.tiers, [g]: { ...t, ...c } } });
              return (
                <div key={g} className="flex items-center gap-1.5 text-[12px]">
                  <span className="w-14 truncate font-medium">{g}</span>
                  <input type="color" value={t.color ?? style.color}
                    onChange={(e) => patchTier({ color: e.target.value })}
                    className="size-6 cursor-pointer rounded border border-line bg-card" />
                  <button onClick={() => patchTier({ bold: !t.bold })}
                    className={"grid size-6 place-items-center rounded border font-bold " +
                      (t.bold ? "border-accent bg-accent-soft text-accent" : "border-line bg-card")}>
                    B
                  </button>
                  <button onClick={() => patchTier({ italic: !t.italic })}
                    className={"grid size-6 place-items-center rounded border italic " +
                      (t.italic ? "border-accent bg-accent-soft text-accent" : "border-line bg-card")}>
                    I
                  </button>
                  <Stepper value={t.size ?? style.size} min={10} max={200}
                    width="w-10"
                    onChange={(v) => patchTier({ size: v })} />
                </div>
              );
            })}
          </div>
        )}

        <Opt label="Export presets (the whole look)">
          <select
            value=""
            onChange={(e) => {
              const p = presets[e.target.value];
              if (p) {
                patch({ style: { ...p } });
                toast(`Applied preset '${e.target.value}'`);
              }
            }}
            className="w-full rounded-lg border border-line bg-card px-2 py-1.5 text-[13px] outline-none"
          >
            <option value="">
              {Object.keys(presets).length
                ? "Apply a preset…"
                : "No presets saved yet"}
            </option>
            {Object.keys(presets).sort().map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <div className="mt-1.5 flex gap-1.5">
            <input
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              placeholder="Preset name"
              className="min-w-0 flex-1 rounded-lg border border-line bg-card px-2.5 py-1.5 text-[12.5px] outline-none focus:ring-2 focus:ring-accent/30"
            />
            <button
              onClick={() => {
                const n = presetName.trim();
                if (!n) return;
                const next = { ...presets, [n]: { ...style } };
                setPresets(next);
                try { localStorage.setItem("scrollPresets", JSON.stringify(next)); } catch { /* fine */ }
                setPresetName("");
                toast(`Preset '${n}' saved`);
              }}
              className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-accent-dark"
            >
              Save
            </button>
          </div>
        </Opt>
      </div>

      {/* preview area */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="text-[12.5px] text-ink-muted">
          {scroll.name}: {entries.length} names · exports as{" "}
          {layout.width}×{layout.height}px JPEG
          {layout.rows ? ` · ${layout.rows} rows` : ""}
        </div>
        <div
          ref={holderRef}
          className="grid min-h-0 flex-1 place-items-center overflow-auto rounded-xl border border-line bg-shell"
        >
          <canvas ref={canvasRef} className="m-3 rounded shadow-lg" />
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setZoom((z) => Math.max(0.03, (z ?? fitScale) / 1.25))}
            className="grid size-8 place-items-center rounded-lg border border-line hover:bg-shell">
            <ZoomOut size={15} />
          </button>
          <button onClick={() => setZoom((z) => Math.min(4, (z ?? fitScale) * 1.25))}
            className="grid size-8 place-items-center rounded-lg border border-line hover:bg-shell">
            <ZoomIn size={15} />
          </button>
          <button onClick={() => setZoom(1)}
            className="rounded-lg border border-line px-2.5 py-1.5 text-[12.5px] font-medium hover:bg-shell">
            100%
          </button>
          <button onClick={() => setZoom(null)}
            className="rounded-lg border border-line px-2.5 py-1.5 text-[12.5px] font-medium hover:bg-shell">
            Fit
          </button>
          <span className="ml-1 text-[12px] tabular-nums text-ink-muted">
            {Math.round(scale * 100)}%{zoom === null ? " · fit" : ""}
          </span>
          <span className="ml-2 text-[11.5px] text-ink-muted">
            mouse wheel zooms · drag scrollbars to pan
          </span>
          <div className="flex-1" />
          <button
            onClick={copyText}
            className="rounded-lg border border-line px-3 py-1.5 text-[12.5px] font-medium hover:bg-shell"
          >
            {copied ? "Copied ✓" : "Copy text 📋"}
          </button>
          <button
            onClick={exportImage}
            className="flex items-center gap-1.5 rounded-lg bg-ok px-3 py-1.5 text-[12.5px] font-semibold text-white hover:brightness-110"
          >
            <Download size={14} /> Export image…
          </button>
        </div>
      </div>
    </div>
  );
}
