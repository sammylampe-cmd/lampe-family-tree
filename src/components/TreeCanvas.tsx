"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Avatar, Icon, MenuButton, Segmented, useApp, useShare, useSubtitle } from "./ui";
import { casualName } from "@/lib/kinship";
import { lifespan, store, surnameOf } from "@/lib/format";
import { prefersReducedMotion, tapFeedback } from "@/lib/haptics";
import { focusPoint, layoutFocus, layoutTree, type Placed, type SideId } from "@/lib/layout";
import { shareUrl, type NavTree } from "@/lib/nav";

type View = { x: number; y: number; s: number };
type Line = { key: string; d: string; kind: string; x1: number; x2: number; y1: number; y2: number };
type Mode = "direct" | "all" | "sammy" | "frasier";

const W = 112;
const H = 108;
const ROW = 200;
const MODES: [Mode, string][] = [["direct", "Direct"], ["all", "Everyone"], ["sammy", "Sammy"], ["frasier", "Frasier"]];
const clampS = (s: number) => Math.min(1.8, Math.max(0.005, s));

function line(key: string, d: string, kind: string): Line {
  const t = d.split(/[\s,]+/);
  let x = 0, y = 0, x1 = Infinity, x2 = -Infinity, y1 = Infinity, y2 = -Infinity;
  for (let i = 0; i < t.length; ) {
    const c = t[i++];
    if (c === "M" || c === "L") { x = +t[i++]; y = +t[i++]; } else if (c === "H") x = +t[i++]; else if (c === "V") y = +t[i++];
    x1 = Math.min(x1, x); x2 = Math.max(x2, x); y1 = Math.min(y1, y); y2 = Math.max(y2, y);
  }
  return { key, d, kind, x1, x2, y1, y2 };
}

const Card = memo(function Card({ node, state, onTap, onExpand }: { node: Placed; state: string; onTap: (n: Placed) => void; onExpand?: (id: string) => void }) {
  const last = surnameOf(node);
  const years = lifespan(node);
  return (
    <div className={`node ${state} ${node.faded ? "faded" : ""}`} style={{ left: node.x - W / 2, top: node.y - H / 2 }} data-person={node.id}>
      <button type="button" className="node-card" aria-label={[node.displayName, years].filter(Boolean).join(", ")} onClick={() => onTap(node)}>
        <Avatar person={node} size={42} />
        <span className={`node-name ${node.shortName.length > 10 ? "long" : ""}`}>{node.nameUnknown ? "Unknown" : node.shortName}</span>
        {last && <span className={`node-last ${last.length > 12 ? "long" : ""}`}>{last}</span>}
        {years && <span className="node-years">{years}</span>}
      </button>
      {state.includes("me") && <span className="node-tag">You</span>}
      {onExpand && node.hiddenFamily > 0 && (
        <button type="button" className="node-more" aria-label={`Show ${node.hiddenFamily} more family of ${node.shortName}`} onClick={() => onExpand(node.id)}>
          <span>+{node.hiddenFamily}</span>
        </button>
      )}
    </div>
  );
});

export function TreeCanvas({ tree, branches, families, trail, center, selected, onTree, onExpand, onFocus, onBack, onExit }: {
  tree: NavTree; branches: Set<string>; families: Set<string>; trail: string[]; center: { id: string; n: number; branch?: string } | null; selected: string | null;
  onTree: (t: NavTree) => void; onExpand: (id: string) => void; onFocus: (id: string) => void; onBack: () => void; onExit: () => void;
}) {
  const { data, people, me, open, pickMe } = useApp();
  const subtitle = useSubtitle();
  const share = useShare();
  const focusId = trail[trail.length - 1] ?? null;
  const focused = focusId ? people.get(focusId) ?? null : null;
  const prev = trail.length > 1 ? people.get(trail[trail.length - 2]) : null;
  const [ring, setRing] = useState(false);
  const [intro, setIntro] = useState(false);
  const side: SideId | null = tree.startsWith("sammy") ? "sammy" : tree.startsWith("frasier") ? "frasier" : null;
  const everyone = tree === "all" || tree.endsWith("-all");
  const mode: Mode = side ?? (tree === "all" ? "all" : "direct");

  useEffect(() => setIntro(!store("family-intro")), []);
  const dismissIntro = () => { store("family-intro", "1"); setIntro(false); };

  const layout = useMemo(() => focusId
    ? layoutFocus(data, focusId, ring)
    : layoutTree(data, { filter: side ?? (everyone ? "all" : "direct"), openBranches: branches, openFamilies: families, showEveryone: everyone, side }),
  [data, focusId, ring, side, everyone, branches, families]);
  const byId = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const canExpand = useMemo(() => Boolean(focusId) && layoutFocus(data, focusId!, true).nodes.length > layoutFocus(data, focusId!, false).nodes.length, [data, focusId]);
  // Family names pinned over the zoomed-out overview, one for each stretch of the chart.
  const regions = useMemo(() => {
    if (layout.nodes.length < 150) return [];
    const slices = new Map<number, Placed[]>();
    for (const n of layout.nodes) { const k = Math.floor(n.x / 600); slices.set(k, [...(slices.get(k) ?? []), n]); }
    const out: { name: string; x: number; y: number; side: string }[] = [];
    for (const [, g] of [...slices].sort((p, q) => p[0] - q[0])) {
      const count = new Map<string, number>();
      for (const n of g) if (n.surname && !n.nameUnknown && !n.childNamesOnly) count.set(n.surname, (count.get(n.surname) ?? 0) + 1);
      const ranked = [...count].sort((p, q) => q[1] - p[1]);
      const pick = ranked.find(([name, k], i) => i < 3 && k >= 2 && !out.slice(-3).some((o) => o.name === name));
      if (!pick) continue;
      const mine = g.filter((n) => n.surname === pick[0]).sort((p, q) => p.x - q.x);
      const ys = g.map((n) => n.y).sort((p, q) => p - q);
      out.push({ name: pick[0], x: mine[mine.length >> 1].x, y: Math.max(ys[0], Math.min(ys[ys.length - 1], ys[ys.length >> 1] + [-300, 100, 300, -100][out.length % 4])), side: mine[0].side });
    }
    return out;
  }, [layout]);
  const bounds = useMemo(() => {
    const xs = layout.nodes.map((n) => n.x), ys = layout.nodes.map((n) => n.y);
    return { x1: Math.min(...xs) - W / 2, x2: Math.max(...xs) + W / 2, y1: Math.min(...ys) - H / 2, y2: Math.max(...ys) + H / 2 };
  }, [layout]);

  const { lines, couples } = useMemo(() => {
    const lines: Line[] = [];
    const couples: { id: string; x1: number; x2: number; y: number; year: number | null; divorced: boolean }[] = [];
    for (const l of layout.links ?? []) if (l.kind !== "marriage") lines.push(line(l.key, l.d, l.kind === "step" ? "step" : l.probable ? "probable" : "descent"));
    for (const f of data.families) {
      const ps = [f.husband, f.wife].map((id) => (id ? byId.get(id) : undefined)).filter((n): n is Placed => Boolean(n)).sort((a, b) => a.x - b.x);
      if (!ps.length) continue;
      const near = ps.length === 2 && ps[0].y === ps[1].y && ps[1].x - ps[0].x < 200;
      if (near) couples.push({ id: f.id, x1: ps[0].x + W / 2, x2: ps[1].x - W / 2, y: ps[0].y, year: f.marriageYear, divorced: f.divorced });
      if (layout.links || f.onTree === false) continue;
      const mx = near ? (ps[0].x + ps[1].x) / 2 : (ps.find((p) => p.id === focusId) ?? ps[0]).x;
      const top = near ? ps[0].y : ps[0].y + H / 2;
      for (const id of f.children) {
        const c = byId.get(id);
        if (!c || c.y <= ps[0].y) continue;
        const bar = c.y - H / 2 - 22;
        const step = c.parentLinks.some((l) => l.type === "step-parent" && ps.some((p) => p.id === l.id));
        lines.push(line(`${f.id}-${id}`, `M ${mx} ${top} V ${bar} H ${c.x} V ${c.y - H / 2}`, step ? "step" : f.confidence === "Probable" ? "probable" : "descent"));
      }
    }
    if (!layout.links) {
      for (const c of layout.nodes) for (const l of c.parentLinks) {
        const p = byId.get(l.id);
        if (!p || p.y >= c.y || data.families.some((f) => f.children.includes(c.id) && (f.husband === l.id || f.wife === l.id))) continue;
        const bar = c.y - H / 2 - 12;
        lines.push(line(`x-${p.id}-${c.id}`, `M ${p.x} ${p.y + H / 2} V ${bar} H ${c.x} V ${c.y - H / 2}`, "step"));
      }
    }
    return { lines, couples };
  }, [layout, byId, data, focusId]);

  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const view = useRef<View>({ x: 0, y: 0, s: 0.8 });
  const committed = useRef<View>(view.current);
  const [v, setV] = useState<View>(view.current);
  const [size, setSize] = useState({ w: 390, h: 700 });
  const anim = useRef(0);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef({ moved: false, x: 0, y: 0, vx: 0, vy: 0, t: 0, dist: 0 });
  const lastTap = useRef(0);

  const paint = useCallback((next: View, force = false) => {
    view.current = next;
    if (canvas.current) canvas.current.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.s})`;
    wrap.current?.parentElement?.classList.toggle("moving", !force);
    const c = committed.current;
    if (force || Math.hypot(next.x - c.x, next.y - c.y) > 120 || Math.abs(next.s / c.s - 1) > 0.15) {
      committed.current = next;
      setV(next);
    }
  }, []);
  const stop = () => cancelAnimationFrame(anim.current);
  const go = useCallback((to: View, instant = false) => {
    cancelAnimationFrame(anim.current);
    if (instant || prefersReducedMotion()) return paint(to, true);
    const from = view.current, t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / 420), e = 1 - (1 - t) ** 3;
      paint({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, s: from.s + (to.s - from.s) * e }, t === 1);
      if (t < 1) anim.current = requestAnimationFrame(tick);
    };
    anim.current = requestAnimationFrame(tick);
  }, [paint]);

  useLayoutEffect(() => {
    const el = wrap.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => { ro.disconnect(); cancelAnimationFrame(anim.current); };
  }, []);

  const dims = () => ({ w: wrap.current?.clientWidth || 390, h: wrap.current?.clientHeight || 700 });
  const base = () => (dims().w < 700 ? 0.88 : 0.92);
  const at = (x: number, y: number, s: number, fy = 0.5): View => ({ s, x: dims().w / 2 - x * s, y: dims().h * fy - y * s });
  // The part of the screen left clear by the floating controls.
  const frame = () => {
    const root = wrap.current?.parentElement;
    const top = (root?.querySelector<HTMLElement>(".tree-top")?.offsetHeight ?? 70) + 8;
    const tab = document.querySelector<HTMLElement>(".tabbar");
    const floor = dims().h - (tab ? tab.getBoundingClientRect().top : dims().h - 80) + 12;
    const card = root?.querySelector<HTMLElement>(".peek, .intro");
    const showIntro = !me && !focusId && !tree && !branches.size && !families.size && !store("family-intro");
    const lift = (card ? card.offsetHeight + 12 : showIntro ? 84 : 0) + (focusId ? 8 : everyone || side || branches.size || me ? 56 : 24);
    const bottom = floor + lift;
    return { top, bottom, avail: Math.max(200, dims().h - top - bottom) };
  };
  // Keep some of the tree on screen however far it is flung.
  const clampView = (c: View): View => {
    const { w, h } = dims(), m = 90;
    return { s: c.s, x: Math.min(w - m - bounds.x1 * c.s, Math.max(m - bounds.x2 * c.s, c.x)), y: Math.min(h - m * 2 - bounds.y1 * c.s, Math.max(m * 2 - bounds.y2 * c.s, c.y)) };
  };

  function fit(instant = false) {
    const { w } = dims(), fr = frame();
    const bw = bounds.x2 - bounds.x1, bh = bounds.y2 - bounds.y1;
    const s = clampS(Math.max(Math.min((w - 32) / bw, fr.avail / bh, 1), Math.min(0.2, (fr.avail - 60) / bh)));
    const half = w / 2 / s;
    const cx = Math.min(bounds.x2 - half, Math.max(bounds.x1 + half, (w / 2 - view.current.x) / view.current.s));
    go({ s, x: w / 2 - (bw * s > w ? cx : (bounds.x1 + bounds.x2) / 2) * s, y: fr.top + fr.avail / 2 - ((bounds.y1 + bounds.y2) / 2) * s }, instant);
  }
  // Frame a person together with the spouse beside them.
  const coupleX = (n: Placed) => {
    const mate = n.spouseIds.map((id) => byId.get(id)).find((m) => m && m.y === n.y && Math.abs(m.x - n.x) < 200);
    return mate ? (n.x + mate.x) / 2 : n.x;
  };
  // Show whole rows, so no card starts out sliced by the controls.
  function rows(x: number, bottomY: number, max: number, min = 0.68): View {
    const { w } = dims(), fr = frame();
    const total = Math.round((bottomY - H / 2 - (bounds.y1 + H / 2)) / ROW) + 1;
    const span = (n: number) => (n - 1) * ROW + H + 16;
    let n = Math.min(total, Math.max(2, Math.floor((fr.avail / min - H - 16) / ROW) + 1));
    while (n > 2 && fr.avail / span(n) < min) n -= 1;
    const s = Math.max(0.55, Math.min(max, fr.avail / span(n)));
    const slack = Math.max(0, fr.avail - span(n) * s);
    return { s, x: w / 2 - x * s, y: fr.top + slack / 2 + (span(n) - 16) * s - bottomY * s };
  }
  function home(instant = false) {
    const { w } = dims(), fr = frame();
    const target = focusId ? byId.get(focusId) : null;
    if (target) {
      const span = bounds.y2 - bounds.y1 + 20, all = (w - 24) / (bounds.x2 - bounds.x1);
      // Show the whole household when it fits legibly; otherwise keep the couple centered.
      const whole = all >= 0.7;
      const s = Math.max(0.62, Math.min(1.05, fr.avail / span, whole ? all : (w - 24) / 440));
      const cy = span * s > fr.avail ? target.y : (bounds.y1 + bounds.y2) / 2;
      const cx = whole ? (bounds.x1 + bounds.x2) / 2 : coupleX(target);
      return go({ s, x: w / 2 - cx * s, y: fr.top + fr.avail / 2 - cy * s }, instant);
    }
    const mine = me && byId.get(me.id);
    if (mine) {
      const below = Math.min(bounds.y2, mine.y + ROW + H / 2);
      return go(rows(coupleX(mine), below, base()), instant);
    }
    const p = focusPoint(layout.nodes, layout.canvasW, layout.canvasH);
    const core = byId.get("I3") ?? byId.get("I6");
    if (everyone && core) {
      // Open over the fullest stretch near the middle of the family.
      const s = w < 700 ? 0.48 : 0.6, half = w / 2 / s, cy = 1060;
      const crowd = (x: number) => layout.nodes.filter((n) => Math.abs(n.x - x) < half && Math.abs(n.y - cy) <= 400).length;
      let best = core.x, most = -1;
      for (let x = core.x - 900; x <= core.x + 900; x += 150) {
        const k = crowd(x) - Math.abs(x - core.x) / 300;
        if (k > most) { most = k; best = x; }
      }
      return go({ s, x: w / 2 - best * s, y: fr.top + fr.avail / 2 - cy * s }, instant);
    }
    let s = base();
    if (core && w < 700) {
      const xs = [core, ...[...core.spouseIds, ...core.childIds, ...core.parentIds].map((id) => byId.get(id))].filter((n): n is Placed => Boolean(n)).map((n) => n.x);
      const [x1, x2] = [Math.min(...xs), Math.max(...xs)];
      s = Math.max(0.7, Math.min(s, (w - 24) / (x2 - x1 + W)));
      // Leave the open side clear for the sign pointing to the other half of the family.
      const spare = Math.max(0, (w - 24) / s - (x2 - x1 + W));
      p.x = (x1 + x2) / 2 - (core.id === "I3" && !side ? Math.min(spare / 2, 60) : 0);
    }
    go(rows(p.x, bounds.y2, s), instant);
  }

  const lastKey = useRef<string | null>(null);
  const lastCenter = useRef(0);
  const anchor = useRef<Placed | null>(null);
  const saved = useRef<{ tree: string; view: View } | null>(null);
  useLayoutEffect(() => {
    const key = `${tree}|${focusId}|${ring}`;
    const first = lastKey.current === null;
    const wasFocused = !first && lastKey.current!.split("|")[1] !== "null";
    if (focusId && !first && !wasFocused) saved.current = { tree: lastKey.current!.split("|")[0], view: view.current };
    const fresh = center && center.n !== lastCenter.current;
    if (fresh) lastCenter.current = center.n;
    let target = fresh && !focusId ? byId.get(center.id) : undefined;
    if (target && center?.branch) {
      const group = layout.nodes.filter((n) => n.branch === center.branch && !n.directLine);
      const crowd = (n: Placed) => group.filter((m) => Math.abs(m.x - n.x) < 260 && Math.abs(m.y - n.y) < 300).length;
      target = group.map((n) => ({ n, k: crowd(n) })).sort((a, b) => b.k - a.k)[0]?.n ?? target;
    }
    if (anchor.current && key === lastKey.current) {
      const now = byId.get(anchor.current.id);
      if (now) paint({ ...view.current, x: view.current.x - (now.x - anchor.current.x) * view.current.s }, true);
      anchor.current = null;
      return;
    }
    if (target) {
      const { w, h } = dims(), c = view.current;
      const sx = target.x * c.s + c.x, sy = target.y * c.s + c.y;
      if (first || key !== lastKey.current || sx < 60 || sx > w - 60 || sy < 160 || sy > h - 100) go(center?.branch ? rows(target.x, Math.min(bounds.y2, target.y + ROW + H / 2), base()) : at(target.x, target.y, Math.max(c.s, base())), first);
    } else if (key !== lastKey.current) {
      if (!focusId && wasFocused && saved.current?.tree === tree) go(saved.current.view, true);
      else home(first || Boolean(focusId) !== wasFocused || key.split("|")[0] !== lastKey.current!.split("|")[0]);
    }
    if (!focusId) saved.current = null;
    lastKey.current = key;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, center]);

  const reselect = useRef(() => {});
  reselect.current = () => (focusId ? onExit() : home());
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail === "tree") reselect.current(); };
    window.addEventListener("family-reselect", on);
    return () => window.removeEventListener("family-reselect", on);
  }, []);

  const zoomAt = useCallback((s0: number, px: number, py: number, smooth = false) => {
    const c = view.current, s = clampS(s0), k = s / c.s;
    const next = { s, x: px - (px - c.x) * k, y: py - (py - c.y) * k };
    if (smooth) go(next); else paint(next);
  }, [go, paint]);

  useEffect(() => {
    const el = wrap.current!;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(anim.current);
      const r = el.getBoundingClientRect();
      const dy = Math.max(-60, Math.min(60, e.deltaY));
      zoomAt(view.current.s * Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.003)), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const mid = () => {
    const [a, b] = [...ptrs.current.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  };
  function down(e: React.PointerEvent) {
    stop();
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = drag.current;
    if (ptrs.current.size === 1) Object.assign(g, { moved: false, x: e.clientX, y: e.clientY, vx: 0, vy: 0, t: e.timeStamp });
    else if (ptrs.current.size === 2) { const m = mid(); Object.assign(g, { moved: true, x: m.x, y: m.y, dist: m.d, vx: 0, vy: 0 }); }
  }
  function move(e: React.PointerEvent) {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = drag.current, c = view.current;
    if (ptrs.current.size === 2) {
      const m = mid(), r = wrap.current!.getBoundingClientRect();
      const s = clampS(c.s * (m.d / g.dist)), k = s / c.s;
      const px = g.x - r.left, py = g.y - r.top;
      paint({ s, x: px - (px - c.x) * k + (m.x - g.x), y: py - (py - c.y) * k + (m.y - g.y) });
      Object.assign(g, { x: m.x, y: m.y, dist: m.d });
      return;
    }
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.moved) {
      if (Math.hypot(dx, dy) < 8) return;
      g.moved = true;
      wrap.current!.setPointerCapture(e.pointerId);
    }
    const dt = Math.max(8, e.timeStamp - g.t);
    Object.assign(g, { x: e.clientX, y: e.clientY, t: e.timeStamp, vx: g.vx * 0.5 + (dx / dt) * 0.5, vy: g.vy * 0.5 + (dy / dt) * 0.5 });
    paint({ ...c, x: c.x + dx, y: c.y + dy });
  }
  function up(e: React.PointerEvent) {
    if (!ptrs.current.delete(e.pointerId)) return;
    const g = drag.current;
    const rest = [...ptrs.current.values()][0];
    if (rest) return void Object.assign(g, { x: rest.x, y: rest.y, vx: 0, vy: 0 });
    if (!g.moved) {
      if (e.pointerType === "touch" && !(e.target as HTMLElement).closest("button")) {
        if (e.timeStamp - lastTap.current < 300) {
          const r = wrap.current!.getBoundingClientRect();
          zoomAt(view.current.s * 1.6, e.clientX - r.left, e.clientY - r.top, true);
          lastTap.current = 0;
        } else lastTap.current = e.timeStamp;
      }
      return;
    }
    let { vx, vy } = g;
    const settle = () => {
      const c = view.current, to = clampView(c);
      if (to.x !== c.x || to.y !== c.y) go(to); else paint(c, true);
    };
    if (e.timeStamp - g.t > 80 || prefersReducedMotion()) return settle();
    const glide = () => {
      vx *= 0.94; vy *= 0.94;
      const c = view.current, next = { ...c, x: c.x + vx * 16, y: c.y + vy * 16 }, held = clampView(next);
      paint(next);
      if (Math.hypot(vx, vy) < 0.02 || held.x !== next.x || held.y !== next.y) settle();
      else anim.current = requestAnimationFrame(glide);
    };
    anim.current = requestAnimationFrame(glide);
  }

  const handlers = useRef({ onFocus, open, focusId });
  handlers.current = { onFocus, open, focusId };
  const tap = useCallback((n: Placed) => {
    if (drag.current.moved) return;
    tapFeedback();
    const h = handlers.current;
    if (h.focusId && h.focusId !== n.id) h.onFocus(n.id); else h.open(n);
  }, []);
  const expandRef = useRef<(id: string) => void>(() => {});
  expandRef.current = (id) => {
    if (drag.current.moved) return;
    tapFeedback();
    anchor.current = byId.get(id) ?? null;
    onExpand(id);
  };
  const onMore = useCallback((id: string) => expandRef.current(id), []);

  const pad = 260 / v.s;
  const box = { x1: -v.x / v.s - pad, x2: (size.w - v.x) / v.s + pad, y1: -v.y / v.s - pad, y2: (size.h - v.y) / v.s + pad };
  const inView = (x: number, y: number) => x > box.x1 && x < box.x2 && y > box.y1 && y < box.y2;
  const lod = v.s < 0.3 ? "far" : v.s < 0.54 ? "mid" : "near";
  const shown = layout.nodes.filter((n) => inView(n.x, n.y));
  const stroke = Math.max(1.6, 1 / v.s);
  const tags: typeof regions = [];
  if (lod === "far") for (const r of regions) {
    if (inView(r.x, r.y) && !tags.some((t) => Math.abs(t.x - r.x) * v.s < (t.name.length + r.name.length) * 4.5 + 30 && Math.abs(t.y - r.y) * v.s < 32)) tags.push(r);
  }
  // Point the way to close relatives who sit far off screen.
  const signs: { n: Placed; left: boolean; y: number; label: string; room: number }[] = [];
  if (lod === "near" && !focusId) {
    const sx = (n: Placed) => n.x * v.s + v.x, sy = (n: Placed) => n.y * v.s + v.y;
    const visible = shown.filter((n) => sx(n) > 0 && sx(n) < size.w && sy(n) > 60 && sy(n) < size.h - 100).sort((p, q) => q.y - p.y);
    for (const left of [true, false]) {
      const dist = (n: Placed) => (left ? sx(n) : size.w - sx(n));
      const far = visible.flatMap((o) => [...o.parentIds, ...o.childIds].map((id) => byId.get(id))).find((n) => n && dist(n) < -250);
      if (!far) continue;
      const mate = far.spouseIds.map((id) => byId.get(id)).find((m) => m && m.y === far.y && Math.abs(m.x - far.x) < 200);
      const pair = mate ? [far, mate].sort((p, q) => p.x - q.x) : [far];
      const label = pair.map((o) => (o.nameUnknown ? "Unknown" : o.shortName)).join(" & ");
      const roomAt = (ry: number) => Math.min(size.w, ...shown.filter((n) => n.y === ry && dist(n) > -60).map((n) => dist(n) - (W / 2) * v.s)) - 18;
      const ok = (ry: number) => { const y = ry * v.s + v.y; return y > 100 && y < size.h - 190; };
      const need = label.length * 8 + 76;
      let ry = [far.y, far.y - ROW, far.y + ROW].find((r) => ok(r) && roomAt(r) >= need);
      let room = ry === undefined ? 0 : roomAt(ry);
      if (ry === undefined) {
        // No room beside the row, so sit in the gap below it.
        ry = [far.y + ROW / 2 + 8, far.y - ROW / 2 + 8, far.y + ROW * 1.5 + 8].find(ok);
        room = size.w - 24;
      }
      if (ry !== undefined) signs.push({ n: far, left, y: ry * v.s + v.y, label, room });
    }
  }
  const zoomBy = (k: number) => zoomAt(view.current.s * k, size.w / 2, size.h / 2, true);

  return (
    <div className="tree">
      <div ref={wrap} className="tree-wrap" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onKeyDown={() => { drag.current.moved = false; }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest("button") || window.matchMedia("(pointer: coarse)").matches) return;
          const r = e.currentTarget.getBoundingClientRect();
          zoomAt(view.current.s * 1.6, e.clientX - r.left, e.clientY - r.top, true);
        }}>
        <div ref={canvas} className={`tree-canvas ${lod}`}>
          <svg className="tree-lines" width={layout.canvasW} height={layout.canvasH} aria-hidden="true">
            {lines.filter((l) => l.x2 > box.x1 && l.x1 < box.x2 && l.y2 > box.y1 && l.y1 < box.y2).map((l) => (
              <path key={l.key} d={l.d} className={`ln ${l.kind}`} strokeWidth={stroke} />
            ))}
            {couples.filter((c) => inView(c.x1, c.y)).map((c) => (
              <g key={c.id} className={`couple ${c.divorced ? "divorced" : ""}`}>
                {lod === "mid" ? <path d={`M${c.x1 - 24} ${c.y - 5}H${c.x2 + 24}M${c.x1 - 24} ${c.y + 5}H${c.x2 + 24}`} strokeWidth={stroke} /> : <path d={`M${c.x1} ${c.y - 3}H${c.x2}M${c.x1} ${c.y + 3}H${c.x2}`} strokeWidth={stroke} />}
                {lod === "near" && c.year && <text x={(c.x1 + c.x2) / 2} y={c.y - 10}>{c.year}</text>}
              </g>
            ))}
          </svg>
          {shown.map((n) => {
            const state = `${n.id === focusId ? "focused" : ""} ${n.id === selected ? "selected" : ""} ${n.id === me?.id ? "me" : ""}`;
            if (lod === "near") return <Card key={n.id} node={n} state={state} onTap={tap} onExpand={focusId ? undefined : onMore} />;
            if (lod === "mid") return (
              <button key={n.id} type="button" tabIndex={-1} aria-label={n.displayName} className={`mini ${n.side} ${state}`} style={{ left: n.x - 62, top: n.y - 32 }}
                onClick={() => { if (!drag.current.moved) go(at(n.x, n.y, base())); }}>
                <Avatar person={n} size={64} />
                <span>{n.nameUnknown ? "" : n.shortName}</span>
                <small>{surnameOf(n)}</small>
              </button>
            );
            return (
              <button key={n.id} type="button" tabIndex={-1} aria-label={n.displayName} className={`dot ${n.side} ${state}`} style={{ left: n.x, top: n.y }}
                onClick={() => { if (!drag.current.moved) go(at(n.x, n.y, base())); }} />
            );
          })}
          {lod === "far" && tags.map((r) => <button key={r.x} type="button" tabIndex={-1} className={`region ${r.side}`} style={{ left: r.x, top: r.y, transform: `translate(-50%, -50%) scale(${1 / v.s})` }} onClick={() => { if (!drag.current.moved) go(at(r.x, r.y, 0.5)); }}>{r.name}</button>)}
        </div>
      </div>

      {signs.map((g) => (
        <button key={g.n.id} type="button" className={`sign glass ${g.left ? "left" : "right"}`} style={{ top: g.y, maxWidth: g.room }} aria-label={`Go to ${g.label}`}
          onClick={() => { tapFeedback(); go(rows(coupleX(g.n), Math.min(bounds.y2, g.n.y + ROW + H / 2), base())); }}>
          <Icon name={g.left ? "back" : "next"} size={16} /><Avatar person={g.n} size={26} /><span>{g.label}</span>
        </button>
      ))}

      <header className="tree-top">
        <h1 className="sr-only">Family Tree</h1>
        <div className="tree-bar">
          {focused ? (
            <div className="tree-pills">
              <button type="button" className="glass pill" onClick={onBack}><Icon name="back" size={18} />{prev ? prev.shortName : "Tree"}</button>
              {prev && <button type="button" className="glass pill" onClick={onExit}>Full tree</button>}
            </div>
          ) : (
            <div className="glass seg-wrap"><Segmented label="Who to show" value={mode} options={MODES} onChange={(m) => onTree(m === "direct" ? "" : m)} /></div>
          )}
          {focused && <button type="button" className="glass pill icon-only" aria-label="Recenter" onClick={() => { tapFeedback(); home(); }}><Icon name="target" size={20} /></button>}
          <MenuButton />
        </div>
      </header>

      <div className="tree-dock">
        {!focused && <div className="tree-dock-row">
          <div className="tree-actions">
            {lod === "far" && tree === "all" && <div className="sides"><span><i className="swatch sammy" />Sammy’s side</span><span><i className="swatch frasier" />Frasier’s side</span></div>}
            {me && !side && !everyone && !branches.size && !families.size && <button type="button" className="glass pill" onClick={() => onFocus(me.id)}><Icon name="people" size={18} />My family</button>}
            {!focused && side && <button type="button" className="glass pill" onClick={() => onTree(everyone ? side : `${side}-all`)}><Icon name="layers" size={18} />{everyone ? "Show fewer" : "Show everyone"}</button>}
            {!focused && !side && !everyone && (branches.size > 0 || families.size > 0) && <button type="button" className="glass pill" onClick={() => onTree("")}><Icon name="close" size={16} />Collapse</button>}
            {!focused && everyone && <button type="button" className="glass pill" onClick={() => (v.s < 0.3 ? home() : fit())}><Icon name="expand" size={18} />{v.s < 0.3 ? "Zoom back in" : "Overview"}</button>}
          </div>
          <div className="tree-tools glass">
            <button type="button" className="zoom" aria-label="Zoom in" onClick={() => zoomBy(1.4)}><Icon name="plus" size={20} /></button>
            <button type="button" className="zoom" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.4)}><Icon name="minus" size={20} /></button>
            <button type="button" aria-label={me && !focused && byId.has(me.id) ? "Center on me" : "Recenter"} onClick={() => { tapFeedback(); home(); }}><Icon name="target" size={20} /></button>
          </div>
        </div>}

        {intro && !me && !focused && !tree && !branches.size && !families.size && (
          <div className="intro glass">
            <div className="row-text"><strong>Are you in this tree?</strong><p>See how you’re related</p></div>
            <button type="button" className="btn small" onClick={pickMe}>Find me</button>
            <button type="button" className="close-btn" aria-label="Dismiss" onClick={dismissIntro}><Icon name="close" size={14} /></button>
          </div>
        )}

        {focused && (
          <section className="peek glass" aria-label={`${focused.displayName}’s family`}>
            <button type="button" className="peek-main" onClick={() => open(focused)}>
              <Avatar person={focused} size={48} />
              <span className="row-text"><strong className="row-title">{casualName(focused)}</strong><span className="row-sub">{focused.id === me?.id ? "Tap any relative to explore" : subtitle(focused) || "Tap any relative to explore"}</span></span>
            </button>
            <div className="peek-actions">
              <button type="button" className="btn small" onClick={() => open(focused)}>Profile</button>
              {canExpand && <button type="button" className="btn gray small" aria-pressed={ring} onClick={() => { tapFeedback(); setRing(!ring); }}><Icon name="layers" size={17} />{ring ? "Less family" : "More family"}</button>}
              <button type="button" className="btn gray small round" aria-label="Share this view" onClick={() => share(shareUrl({ focus: focused.id }), `${casualName(focused)}’s family`)}><Icon name="share" size={18} /></button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
