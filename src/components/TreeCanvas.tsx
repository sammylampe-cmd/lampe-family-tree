"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { FocusPeek } from "./FocusPeek";
import { LocateIcon } from "./Icons";
import { prefersReducedMotion } from "@/lib/haptics";
import { focusPoint, layoutFocus, layoutTree, NODE_H, type SideId } from "@/lib/layout";
import type { FamilyData, FilterId, Person } from "@/lib/types";

type Props = {
  data: FamilyData;
  filter: FilterId;
  openBranches: ReadonlySet<string>;
  openFamilies: ReadonlySet<string>;
  expandAll: boolean;
  expandedSide: SideId | null;
  onToggleBranch: (branch: string) => void;
  onToggleFamily: (personId: string) => void;
  onExpandAll: () => void;
  onExpandSide: (side: SideId) => void;
  onCollapse: () => void;
  onOpen: (person: Person, rect?: DOMRect | null) => void;
  onFocus: (person: Person) => void;
  onShowEveryone: () => void;
  onFocusBack: () => void;
  onFocusCrumb: (personId: string) => void;
  onToggleRing: () => void;
  onPan?: () => void;
  focusId: string | null;
  familyFocusId: string | null;
  focusTrail: string[];
  includeRing: boolean;
};

type View = { x: number; y: number; scale: number };
type Detail = "dot" | "initials" | "card";

function years(person: Person) {
  if (person.living) return "Living";
  if (!person.birthYear && !person.deathYear) return "";
  return `${person.birthYear ?? "?"}–${person.deathYear ?? ""}`;
}

function clampScale(scale: number) {
  return Math.min(1.8, Math.max(0.03, scale));
}

function detailFor(scale: number): Detail {
  if (scale < 0.22) return "dot";
  if (scale < 0.46) return "initials";
  return "card";
}

function initials(person: Person) {
  const parts = person.shortName.split(/\s+/).filter(Boolean);
  const letters = `${parts[0]?.[0] ?? ""}${parts.length > 1 ? parts[parts.length - 1][0] : ""}`;
  return letters.toUpperCase() || "?";
}

export function TreeCanvas({
  data,
  filter,
  openBranches,
  openFamilies,
  expandAll,
  expandedSide,
  onToggleBranch,
  onToggleFamily,
  onExpandAll,
  onExpandSide,
  onCollapse,
  onOpen,
  onFocus,
  onShowEveryone,
  onFocusBack,
  onFocusCrumb,
  onToggleRing,
  onPan,
  focusId,
  familyFocusId,
  focusTrail,
  includeRing,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const layout = useMemo(
    () =>
      familyFocusId
        ? layoutFocus(data, familyFocusId, includeRing)
        : layoutTree(data, {
            filter,
            openBranches,
            openFamilies,
            showEveryone: expandAll,
            side: expandedSide,
          }),
    [data, filter, openBranches, openFamilies, expandAll, expandedSide, familyFocusId, includeRing],
  );
  const peopleById = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data]);
  const [detailsHint, setDetailsHint] = useState(false);
  const [peekOpen, setPeekOpen] = useState(true);
  const hintPending = useRef(false);
  const focusedPerson = familyFocusId ? peopleById.get(familyFocusId) ?? null : null;
  const previousFocusId = focusTrail.length > 1 ? focusTrail[focusTrail.length - 2] : null;
  const previousPerson = previousFocusId ? peopleById.get(previousFocusId) ?? null : null;

  const openFocusedDetails = () => {
    if (!focusedPerson) return;
    const card = wrapRef.current?.querySelector<HTMLElement>(`[data-person="${CSS.escape(focusedPerson.id)}"] .person-node`);
    try {
      localStorage.setItem("lampe-focus-details-hint", "seen");
    } catch {
      /* private mode */
    }
    setDetailsHint(false);
    onOpen(focusedPerson, card?.getBoundingClientRect() ?? null);
  };
  const byId = useMemo(() => new Map(layout.nodes.map((node) => [node.id, node])), [layout.nodes]);
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 0.42 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const lastPan = useRef<{ x: number; y: number; t: number } | null>(null);
  const velocity = useRef({ x: 0, y: 0 });
  const pinch = useRef<{ dist: number; scale: number; cx: number; cy: number } | null>(null);
  const moved = useRef(false);
  const inertia = useRef<number | null>(null);
  const zoomAnim = useRef<number | null>(null);
  const frame = useRef<number | null>(null);
  const viewRef = useRef(view);
  const committed = useRef(view);

  const applyTransform = (next: View) => {
    viewRef.current = next;
    const canvas = canvasRef.current;
    if (canvas) canvas.style.transform = `translate3d(${next.x}px, ${next.y}px, 0) scale(${next.scale})`;
  };

  const commitView = (next: View) => {
    applyTransform(next);
    committed.current = next;
    setView(next);
  };

  const scheduleCommit = () => {
    if (frame.current != null) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = null;
      const next = viewRef.current;
      const prev = committed.current;
      const wrap = wrapRef.current;
      const movedPx = Math.hypot(next.x - prev.x, next.y - prev.y);
      const scaleChanged = Math.abs(next.scale - prev.scale) > 0.008;
      const detailChanged = detailFor(next.scale) !== detailFor(prev.scale);
      const threshold = wrap ? Math.max(72, wrap.clientWidth * 0.18) : 72;
      if (movedPx > threshold || scaleChanged || detailChanged) commitView(next);
    });
  };

  const stopInertia = () => {
    if (inertia.current != null) {
      cancelAnimationFrame(inertia.current);
      inertia.current = null;
    }
    if (zoomAnim.current != null) {
      cancelAnimationFrame(zoomAnim.current);
      zoomAnim.current = null;
    }
  };

  const animateTo = (next: View) => {
    stopInertia();
    if (prefersReducedMotion()) {
      commitView(next);
      return;
    }
    const start = viewRef.current;
    const started = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - started) / 420);
      const eased = 1 - (1 - t) ** 3;
      const current = {
        scale: start.scale + (next.scale - start.scale) * eased,
        x: start.x + (next.x - start.x) * eased,
        y: start.y + (next.y - start.y) * eased,
      };
      applyTransform(current);
      if (t < 1) {
        scheduleCommit();
        zoomAnim.current = requestAnimationFrame(tick);
      } else {
        zoomAnim.current = null;
        commitView(next);
      }
    };
    zoomAnim.current = requestAnimationFrame(tick);
  };

  const fitAll = () => {
    const wrap = wrapRef.current;
    if (!wrap || layout.nodes.length === 0) return;
    const pad = 28;
    const scale = clampScale(
      Math.min((wrap.clientWidth - pad * 2) / layout.canvasW, (wrap.clientHeight - pad * 2) / layout.canvasH),
    );
    animateTo({
      scale,
      x: (wrap.clientWidth - layout.canvasW * scale) / 2,
      y: (wrap.clientHeight - layout.canvasH * scale) / 2,
    });
  };

  const fitFocus = () => {
    const wrap = wrapRef.current;
    const target = familyFocusId ? byId.get(familyFocusId) : null;
    if (!wrap || !target || layout.nodes.length === 0) return;
    const pad = 18;
    const fit = Math.min(
      (wrap.clientWidth - pad * 2) / layout.canvasW,
      (wrap.clientHeight - pad * 2) / layout.canvasH,
    );
    const scale = clampScale(fit >= 0.5 ? Math.min(fit, 0.78) : 0.52);
    animateTo({
      scale,
      x: wrap.clientWidth / 2 - target.x * scale,
      y: wrap.clientHeight / 2 - target.y * scale + 8,
    });
  };

  const centerOn = (id?: string | null) => {
    const wrap = wrapRef.current;
    if (!wrap || layout.nodes.length === 0) return;
    if (familyFocusId) {
      fitFocus();
      return;
    }
    const target = id ? byId.get(id) : null;
    const fallback = focusPoint(layout.nodes, layout.canvasW, layout.canvasH);
    const point = target
      ? { x: target.x, y: target.y, generation: target.generation }
      : { x: fallback.x, y: fallback.y, generation: 1 };
    const nearby = layout.nodes.filter((node) => Math.abs(node.generation - point.generation) <= 2);
    const top = Math.min(...nearby.map((node) => node.y)) - NODE_H / 2;
    const bottom = Math.max(...nearby.map((node) => node.y)) + NODE_H / 2 + 28;
    const pad = 16;
    const fitScale = (wrap.clientHeight - pad * 2) / Math.max(bottom - top, 1);
    const scale = Math.min(wrap.clientWidth < 700 ? 0.68 : 0.56, Math.max(0.38, fitScale));
    let y = pad - top * scale;
    const focusBottom = y + (point.y + NODE_H / 2 + 28) * scale;
    if (focusBottom > wrap.clientHeight - pad) y -= focusBottom - (wrap.clientHeight - pad);
    if (y + top * scale < pad) y = pad - top * scale;
    animateTo({
      scale,
      x: wrap.clientWidth / 2 - point.x * scale,
      y,
    });
  };

  const seenBranches = useRef(openBranches);
  const seenExpand = useRef(expandAll);

  useEffect(() => {
    if (!familyFocusId) {
      if (hintPending.current) {
        try {
          localStorage.setItem("lampe-focus-details-hint", "seen");
        } catch {
          /* private mode */
        }
        hintPending.current = false;
      }
      setDetailsHint(false);
      return;
    }
    try {
      const unseen = localStorage.getItem("lampe-focus-details-hint") !== "seen";
      setDetailsHint(unseen);
      if (unseen) hintPending.current = true;
    } catch {
      setDetailsHint(true);
      hintPending.current = true;
    }
  }, [familyFocusId]);

  useEffect(() => {
    setPeekOpen(true);
  }, [familyFocusId]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || document.querySelector(".sheet")) return;
      if (!familyFocusId) return;
      if (peekOpen) setPeekOpen(false);
      else onShowEveryone();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [familyFocusId, peekOpen, onShowEveryone]);

  useEffect(() => {
    if (familyFocusId) fitFocus();
    else if (expandAll) fitAll();
    else centerOn(null);
    // Recenter when the filter, expanded layout, family focus, or peek card changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, expandAll, expandedSide, layout.canvasW, layout.canvasH, familyFocusId, includeRing, peekOpen]);

  useEffect(() => {
    if (familyFocusId) return;
    if (focusId && layout.visibleIds.has(focusId)) centerOn(focusId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, layout.visibleIds.has(focusId ?? ""), familyFocusId]);

  useEffect(() => {
    const opened = [...openBranches].find((branch) => !seenBranches.current.has(branch));
    seenBranches.current = openBranches;
    if (expandAll || seenExpand.current !== expandAll) {
      seenExpand.current = expandAll;
      return;
    }
    if (!opened) return;
    const chip = document.querySelector<HTMLElement>(`.branch-strip [data-branch="${CSS.escape(opened)}"]`);
    chip?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
    const node =
      layout.nodes.find((item) => item.branch === opened && !item.directLine) ??
      layout.nodes.find((item) => item.branch === opened);
    if (node) centerOn(node.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openBranches, layout.nodes, expandAll]);

  useLayoutEffect(() => {
    applyTransform(viewRef.current);
  });

  useEffect(() => () => {
    stopInertia();
    if (frame.current != null) cancelAnimationFrame(frame.current);
  }, []);

  const zoomAt = (nextScale: number, clientX: number, clientY: number) => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const current = viewRef.current;
    const scale = clampScale(nextScale);
    const ratio = scale / current.scale;
    applyTransform({
      scale,
      x: px - (px - current.x) * ratio,
      y: py - (py - current.y) * ratio,
    });
    scheduleCommit();
  };

  const startInertia = () => {
    if (prefersReducedMotion()) {
      commitView(viewRef.current);
      return;
    }
    stopInertia();
    let vx = velocity.current.x;
    let vy = velocity.current.y;
    if (Math.hypot(vx, vy) < 0.08) {
      commitView(viewRef.current);
      return;
    }
    const step = () => {
      vx *= 0.92;
      vy *= 0.92;
      if (Math.hypot(vx, vy) < 0.02) {
        inertia.current = null;
        commitView(viewRef.current);
        return;
      }
      const current = viewRef.current;
      applyTransform({ ...current, x: current.x + vx * 16, y: current.y + vy * 16 });
      scheduleCommit();
      inertia.current = requestAnimationFrame(step);
    };
    inertia.current = requestAnimationFrame(step);
  };

  const onPointerDown = (event: React.PointerEvent) => {
    stopInertia();
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved.current = false;
    velocity.current = { x: 0, y: 0 };
    if (pointers.current.size === 1) lastPan.current = { x: event.clientX, y: event.clientY, t: performance.now() };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y),
        scale: viewRef.current.scale,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
      };
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    }
  };

  const onPointerMove = (event: React.PointerEvent) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const wrap = wrapRef.current;
      const rect = wrap?.getBoundingClientRect();
      const nextScale = clampScale(pinch.current.scale * (dist / pinch.current.dist));
      const px = rect ? cx - rect.left : cx;
      const py = rect ? cy - rect.top : cy;
      const panX = cx - pinch.current.cx;
      const panY = cy - pinch.current.cy;
      const current = viewRef.current;
      const ratio = nextScale / current.scale;
      applyTransform({
        scale: nextScale,
        x: px - (px - current.x) * ratio + panX,
        y: py - (py - current.y) * ratio + panY,
      });
      pinch.current = { ...pinch.current, cx, cy };
      moved.current = true;
      onPan?.();
      return;
    }
    if (lastPan.current) {
      const now = performance.now();
      const dx = event.clientX - lastPan.current.x;
      const dy = event.clientY - lastPan.current.y;
      const dt = Math.max(8, now - lastPan.current.t);
      if (!moved.current && Math.hypot(dx, dy) > 8) {
        moved.current = true;
        (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
        onPan?.();
      }
      if (!moved.current) return;
      velocity.current = { x: dx / dt, y: dy / dt };
      lastPan.current = { x: event.clientX, y: event.clientY, t: now };
      const current = viewRef.current;
      applyTransform({ ...current, x: current.x + dx, y: current.y + dy });
    }
  };

  const onPointerUp = (event: React.PointerEvent) => {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 0) {
      lastPan.current = null;
      if (moved.current) startInertia();
      else {
        commitView(viewRef.current);
        const target = event.target as HTMLElement | null;
        if (familyFocusId && peekOpen && target && !target.closest(".person-slot, .float-tools, button")) {
          setPeekOpen(false);
        }
      }
    }
  };

  const detail = detailFor(view.scale);
  const windowBox = useMemo(() => {
    const wrap = wrapRef.current;
    const width = wrap?.clientWidth ?? 412;
    const height = wrap?.clientHeight ?? 700;
    const pad = 220 / view.scale;
    return {
      left: -view.x / view.scale - pad,
      top: -view.y / view.scale - pad,
      right: (width - view.x) / view.scale + pad,
      bottom: (height - view.y) / view.scale + pad,
    };
  }, [view]);

  const visibleNodes = useMemo(
    () =>
      layout.nodes.filter(
        (node) => node.x >= windowBox.left && node.x <= windowBox.right && node.y >= windowBox.top && node.y <= windowBox.bottom,
      ),
    [layout.nodes, windowBox],
  );

  const lines = useMemo(() => {
    return data.families.flatMap((family) => {
      if (family.onTree === false) return [];
      const parents = [family.husband, family.wife]
        .map((id) => (id ? byId.get(id) : null))
        .filter((node): node is NonNullable<typeof node> => Boolean(node));
      return family.children.flatMap((childId) => {
        const child = byId.get(childId);
        if (!child) return [];
        return parents.flatMap((parent) => {
          const left = Math.min(parent.x, child.x);
          const right = Math.max(parent.x, child.x);
          const top = Math.min(parent.y, child.y);
          const bottom = Math.max(parent.y, child.y);
          if (right < windowBox.left || left > windowBox.right || bottom < windowBox.top || top > windowBox.bottom) return [];
          return [{
            key: `${family.id}-${parent.id}-${child.id}`,
            x1: parent.x,
            y1: parent.y + NODE_H / 2 - 8,
            x2: child.x,
            y2: child.y - NODE_H / 2 + 8,
            probable: family.confidence === "Probable",
          }];
        });
      });
    });
  }, [data.families, byId, windowBox]);

  return (
    <div className="tree-stage">
      {familyFocusId ? null : (
        <div className="branch-strip" aria-label="Family branches">
          {expandedSide ? (
            <span className="chip active side-state" role="status">
              {expandedSide === "sammy" ? "Sammy's side" : "Frasier's side"} · {expandAll ? "Expanded" : "Collapsed"}
            </span>
          ) : null}
          {expandedSide ? (
            expandAll ? (
              <button type="button" className="chip active" onClick={onCollapse}>
                Collapse all
              </button>
            ) : (
              <button type="button" className="chip" onClick={onExpandAll}>
                Expand all
              </button>
            )
          ) : expandAll ? (
            <button type="button" className="chip active" onClick={onCollapse}>
              Collapse
            </button>
          ) : (
            <button type="button" className="chip" onClick={onExpandAll}>
              Expand all
            </button>
          )}
          {expandedSide
            ? layout.clusters.map((cluster) => (
                <button
                  key={cluster.id}
                  type="button"
                  className={`chip ${cluster.open ? "active" : ""}`}
                  data-branch={cluster.id}
                  onClick={() => onToggleBranch(cluster.id)}
                >
                  {cluster.open && cluster.hiddenCount === 0 ? `Hide ${cluster.id}` : cluster.label}
                </button>
              ))
            : null}
          <button
            type="button"
            className={`chip ${expandedSide === "sammy" ? "active" : ""}`}
            onClick={() => onExpandSide("sammy")}
          >
            Sammy&apos;s side
          </button>
          <button
            type="button"
            className={`chip ${expandedSide === "frasier" ? "active" : ""}`}
            onClick={() => onExpandSide("frasier")}
          >
            Frasier&apos;s side
          </button>
          {expandedSide
            ? null
            : layout.clusters.map((cluster) => (
                <button
                  key={cluster.id}
                  type="button"
                  className={`chip ${cluster.open ? "active" : ""}`}
                  data-branch={cluster.id}
                  onClick={() => onToggleBranch(cluster.id)}
                >
                  {cluster.open && cluster.hiddenCount === 0 ? `Hide ${cluster.id}` : cluster.label}
                </button>
              ))}
        </div>
      )}
      <div
        ref={wrapRef}
        className="tree-wrap"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={(event) => {
          event.preventDefault();
          zoomAt(viewRef.current.scale * (event.deltaY > 0 ? 0.92 : 1.08), event.clientX, event.clientY);
        }}
      >
        <div
          ref={canvasRef}
          className={`tree-canvas ${familyFocusId ? "focusing" : ""}`}
          style={{
            width: layout.canvasW,
            height: layout.canvasH,
            transform: `translate3d(${view.x}px, ${view.y}px, 0) scale(${view.scale})`,
          }}
        >
          {!familyFocusId && detail === "card" && <div className="side-label" style={{ left: 24, top: 24 }}>Sammy’s side</div>}
          {!familyFocusId && detail === "card" && <div className="side-label" style={{ right: 24, top: 24 }}>Frasier’s side</div>}
          <svg width={layout.canvasW} height={layout.canvasH} style={{ position: "absolute", inset: 0 }}>
            {lines.map((line) => (
              <path
                key={line.key}
                d={`M ${line.x1} ${line.y1} C ${line.x1} ${(line.y1 + line.y2) / 2}, ${line.x2} ${(line.y1 + line.y2) / 2}, ${line.x2} ${line.y2}`}
                fill="none"
                stroke={line.probable ? "rgba(154,107,18,0.55)" : "rgba(90,80,68,0.35)"}
                strokeWidth={(detail === "card" ? (line.probable ? 2 : 1.6) : 1.35) / Math.min(view.scale, 1)}
                strokeDasharray={line.probable ? "6 5" : undefined}
              />
            ))}
          </svg>
          {visibleNodes.map((node) => (
            <div
              key={node.id}
              className={`person-slot detail-${detail} ${node.faded ? "faded" : ""} ${familyFocusId === node.id ? "focused" : ""}`}
              data-person={node.id}
              style={{ left: node.x, top: node.y }}
            >
              <button
                type="button"
                className={`person-node ${node.directLine ? "direct" : ""} ${node.nameUnknown ? "unknown" : ""} ${node.bio ? "has-story" : ""}`}
                aria-label={
                  familyFocusId === node.id
                    ? `${node.shortName}, tap for details`
                    : node.bio
                      ? `${node.shortName}, has a story`
                      : node.shortName
                }
                aria-pressed={familyFocusId === node.id}
                onClick={(event) => {
                  event.stopPropagation();
                  if (moved.current) return;
                  if (familyFocusId === node.id) {
                    openFocusedDetails();
                    return;
                  }
                  onFocus(node);
                }}
              >
                {detail === "card" ? (
                  <div className="person-card">
                    <Avatar person={node} />
                    {familyFocusId === node.id && <span className="details-badge" aria-hidden="true">i</span>}
                    {familyFocusId === node.id && detailsHint && <span className="details-hint">Tap for details</span>}
                    <div className={`node-name ${node.nameUnknown ? "unknown" : ""}`}>{node.shortName}</div>
                    <div className="node-meta">
                      {years(node)}
                      {node.bio ? <span className="story-dot" aria-hidden="true" /> : null}
                    </div>
                  </div>
                ) : (
                  <span
                    className={`person-mark ${node.directLine ? "direct" : ""}`}
                    aria-hidden="true"
                    style={{
                      width: (detail === "dot" ? Math.min(8, Math.max(3, 134 * view.scale * 0.45)) : 22) / view.scale,
                      height: (detail === "dot" ? Math.min(8, Math.max(3, 134 * view.scale * 0.45)) : 22) / view.scale,
                      fontSize: 11 / view.scale,
                    }}
                  >
                    {detail === "initials" ? initials(node) : ""}
                  </span>
                )}
              </button>
              {!familyFocusId && detail === "card" && node.hiddenFamily > 0 && (
                <button
                  type="button"
                  className="family-toggle"
                  aria-label={`Show family of ${node.shortName}`}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleFamily(node.id);
                  }}
                >
                  +{node.hiddenFamily}
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="float-tools">
          {focusedPerson && !peekOpen && (
            <button type="button" className="details-pill" onClick={() => setPeekOpen(true)}>
              Details
            </button>
          )}
          <button
            className="icon-btn"
            type="button"
            onClick={() => (familyFocusId ? fitFocus() : expandAll ? fitAll() : centerOn(null))}
            aria-label={familyFocusId ? "Center the focused family" : expandAll ? "Fit the whole tree" : "Center on Brooks and Lottie"}
          >
            <LocateIcon />
          </button>
        </div>
      </div>
      {focusedPerson && peekOpen && (
        <FocusPeek
          person={focusedPerson}
          previous={previousPerson}
          data={data}
          people={peopleById}
          trail={focusTrail}
          includeRing={includeRing}
          onBack={onFocusBack}
          onHide={() => setPeekOpen(false)}
          onShowEveryone={onShowEveryone}
          onToggleRing={onToggleRing}
          onCrumb={onFocusCrumb}
          onDetails={openFocusedDetails}
        />
      )}
    </div>
  );
}
