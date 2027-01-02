"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Gallery, sortPhotos } from "./PersonSheet";
import { Empty, Group, Icon, MenuButton, PersonRow, Row, SearchField, Sheet, useApp, usePhotos } from "./ui";
import { fold, lifespan, paragraphs, plural } from "@/lib/format";
import { prefersReducedMotion, tapFeedback } from "@/lib/haptics";
import { buildJourneys } from "@/lib/journeys";
import { journeyPhotos } from "@/lib/photos";
import type { Person, Place } from "@/lib/types";

// Camera in normalized world units (0..1) plus zoom.
type Cam = { x: number; y: number; z: number };
type LL = { lat: number; lng: number };
const MIN = 1.5, MAX = 15;
const wx = (lng: number) => (lng + 180) / 360;
const wy = (lat: number) => { const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180); return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI); };
const scale = (z: number) => 256 * 2 ** z;
// Keep the map filling the screen, so its top and bottom edges never show.
let viewH = 700;
const minZ = () => Math.max(MIN, Math.log2(viewH / 256));
const clampCam = (c: Cam): Cam => {
  const z = Math.max(minZ(), Math.min(MAX, c.z)), half = viewH / 2 / scale(z);
  return { x: c.x, y: Math.max(half, Math.min(1 - half, c.y)), z };
};

function fit(pts: LL[], w: number, h: number, bottom = 0): Cam {
  if (!pts.length) return { x: wx(-40), y: wy(35), z: 2.5 };
  const xs = pts.map((p) => wx(p.lng)), ys = pts.map((p) => wy(p.lat));
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const availH = Math.max(120, h - bottom - 170);
  const z = Math.max(minZ(), Math.min(10, Math.log2(Math.min((w - 70) / Math.max(x2 - x1, 1e-6), availH / Math.max(y2 - y1, 1e-6)) / 256)));
  const midY = 130 + availH / 2;
  return clampCam({ x: (x1 + x2) / 2, y: (y1 + y2) / 2 - (midY - h / 2) / scale(z), z });
}

function tilesFor(c: Cam, w: number, h: number, tz: number, dark: boolean) {
  const n = 2 ** tz, size = scale(c.z) / n;
  const left = c.x * n - w / 2 / size, top = c.y * n - h / 2 / size;
  const out = [];
  const style = dark ? "Canvas/World_Dark_Gray_Base" : "World_Street_Map";
  for (let y = Math.max(0, Math.floor(top)); y <= Math.min(n - 1, Math.floor(top + h / size)); y++)
    for (let x = Math.floor(left); x <= Math.floor(left + w / size); x++)
      out.push({ key: `${style}${tz}/${x}/${y}`, url: `https://server.arcgisonline.com/ArcGIS/rest/services/${style}/MapServer/tile/${tz}/${y}/${((x % n) + n) % n}`, l: (x - left) * size, t: (y - top) * size, s: size });
  return out;
}

export function MapView({ target }: { target: { id: string; n: number } | null }) {
  const { data, people } = useApp();
  const photos = usePhotos();
  const journeys = useMemo(() => buildJourneys(data), [data]);
  const el = useRef<HTMLDivElement>(null);
  const cam = useRef<Cam>({ x: wx(-40), y: wy(38), z: 2.5 });
  const [c, setC] = useState(cam.current);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [dark, setDark] = useState(false);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const [journeyId, setJourneyId] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(false);
  const [q, setQ] = useState("");
  const [failed, setFailed] = useState(false);
  const anim = useRef(0);
  const ptrs = useRef(new Map<number, { x: number; y: number }>());
  const g = useRef({ moved: false, x: 0, y: 0, d: 1 });
  const loaded = useRef(false);
  const swipe = useRef(0);
  const lastTap = useRef(0);
  const [tall, setTall] = useState(false);

  const byPlace = useMemo(() => {
    const m = new Map<string, Person[]>();
    for (const p of data.people) {
      if (p.living) continue;
      for (const id of new Set(p.places.map((x) => x.id))) m.set(id, [...(m.get(id) ?? []), p]);
    }
    for (const l of m.values()) l.sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999));
    return m;
  }, [data]);
  const places = useMemo(() => data.places.filter((p) => byPlace.has(p.id)).sort((a, b) => byPlace.get(b.id)!.length - byPlace.get(a.id)!.length), [data, byPlace]);

  // Frame where most of the family lived; far-flung outliers stay a pan away.
  const [region, setRegion] = useState<"us" | "eu">("us");
  const core = useCallback((r: "us" | "eu", width: number) => {
    const main = places.filter((p) => p.lat > 20 && p.lng > -130);
    if (width >= 760) return main;
    return main.filter((p) => (r === "us" ? p.lng > -110 && p.lng < -30 : p.lng > 5 && p.lat > 40));
  }, [places]);

  const set = useCallback((n: Cam) => { cam.current = clampCam(n); setC(cam.current); }, []);
  const fly = useCallback((to: Cam) => {
    cancelAnimationFrame(anim.current);
    if (prefersReducedMotion()) return set(to);
    const from = cam.current, t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / 600), e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
      set({ x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e, z: from.z + (to.z - from.z) * e });
      if (t < 1) anim.current = requestAnimationFrame(tick);
    };
    anim.current = requestAnimationFrame(tick);
  }, [set]);
  const zoomAt = useCallback((z0: number, px: number, py: number): Cam => {
    const r = el.current!, k = cam.current, z = Math.max(minZ(), Math.min(MAX, z0));
    const dx = px - r.clientWidth / 2, dy = py - r.clientHeight / 2;
    return { z, x: k.x + dx / scale(k.z) - dx / scale(z), y: k.y + dy / scale(k.z) - dy / scale(z) };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDark(root.classList.contains("dark"));
    sync();
    const mo = new MutationObserver(sync);
    mo.observe(root, { attributes: true, attributeFilter: ["class"] });
    const node = el.current!;
    let first = true;
    const ro = new ResizeObserver(() => {
      const w = node.clientWidth, h = node.clientHeight;
      setSize({ w, h });
      if (h > 0) viewH = h;
      if (first && w > 0) { first = false; if (!target) set(fit(core("us", w), w, h, 80)); }
    });
    ro.observe(node);
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      cancelAnimationFrame(anim.current);
      const r = node.getBoundingClientRect();
      set(zoomAt(cam.current.z - Math.max(-60, Math.min(60, e.deltaY)) * 0.006, e.clientX - r.left, e.clientY - r.top));
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => { mo.disconnect(); ro.disconnect(); node.removeEventListener("wheel", wheel); cancelAnimationFrame(anim.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const dims = () => { const d = { w: el.current?.clientWidth || 390, h: el.current?.clientHeight || 700 }; viewH = d.h; return d; };
  const select = (p: Place) => {
    tapFeedback();
    setJourneyId(null); setListOpen(false); setPlaceId(p.id); setTall(false);
    const z = Math.max(cam.current.z, 7), { w, h } = dims();
    fly({ x: wx(p.lng) - (w >= 760 ? 190 : 0) / scale(z), y: wy(p.lat) + (w < 760 ? h * 0.16 : 0) / scale(z), z });
  };
  useEffect(() => {
    const p = target && data.places.find((x) => x.id === target.id);
    if (p) { setRegion(p.lng < -30 ? "us" : "eu"); select(p); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  const openJourney = (id: string) => {
    tapFeedback();
    if (id === journeyId) return reset();
    const j = journeys.find((x) => x.id === id)!, { w, h } = dims();
    setPlaceId(null); setJourneyId(id); setTall(false);
    fly(fit(j.stops, w, h, w < 760 ? h * 0.45 : 60));
  };
  const show = (r: "us" | "eu") => { const { w, h } = dims(); setRegion(r); setPlaceId(null); setJourneyId(null); fly(fit(core(r, w), w, h, 80)); };
  const reset = () => show(region);
  const reselect = useRef(reset);
  reselect.current = reset;
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent).detail === "map") reselect.current(); };
    window.addEventListener("family-reselect", on);
    return () => window.removeEventListener("family-reselect", on);
  }, []);

  const mid = () => { const [a, b] = [...ptrs.current.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) || 1 }; };
  const down = (e: React.PointerEvent) => {
    cancelAnimationFrame(anim.current);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.current.size === 1) g.current = { moved: false, x: e.clientX, y: e.clientY, d: 1 };
    else if (ptrs.current.size === 2) g.current = { moved: true, ...mid() };
  };
  const move = (e: React.PointerEvent) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const s = g.current;
    if (ptrs.current.size === 2) {
      const m = mid(), r = el.current!.getBoundingClientRect();
      const n = zoomAt(cam.current.z + Math.log2(m.d / s.d), s.x - r.left, s.y - r.top);
      set({ ...n, x: n.x - (m.x - s.x) / scale(n.z), y: n.y - (m.y - s.y) / scale(n.z) });
      Object.assign(s, m);
      return;
    }
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.moved) { if (Math.hypot(dx, dy) < 6) return; s.moved = true; el.current!.setPointerCapture(e.pointerId); }
    const k = cam.current;
    set({ ...k, x: k.x - dx / scale(k.z), y: k.y - dy / scale(k.z) });
    s.x = e.clientX; s.y = e.clientY;
  };
  const up = (e: React.PointerEvent) => {
    ptrs.current.delete(e.pointerId);
    const r = [...ptrs.current.values()][0];
    if (r) return void Object.assign(g.current, r);
    if (e.type === "pointerup" && e.pointerType === "touch" && !g.current.moved && !(e.target as HTMLElement).closest("button")) {
      if (e.timeStamp - lastTap.current < 300) {
        const box = el.current!.getBoundingClientRect();
        fly(zoomAt(cam.current.z + 1.5, e.clientX - box.left, e.clientY - box.top));
        lastTap.current = 0;
      } else lastTap.current = e.timeStamp;
    }
  };

  const { w, h } = size;
  const S = scale(c.z);
  const pt = (p: LL) => ({ x: (wx(p.lng) - c.x) * S + w / 2, y: (wy(p.lat) - c.y) * S + h / 2 });
  const tz = Math.max(2, Math.min(16, Math.round(c.z)));
  const tiles = w ? [...tilesFor(c, w, h, Math.max(1, tz - 3), dark), ...tilesFor(c, w, h, tz, dark)] : [];
  const journey = journeys.find((j) => j.id === journeyId);
  const place = data.places.find((p) => p.id === placeId);

  const clusters: { x: number; y: number; items: Place[]; n: number }[] = [];
  if (w && !journey) for (const p of places) {
    const { x, y } = pt(p);
    if (x < -50 || y < -50 || x > w + 50 || y > h + 50) continue;
    const n = byPlace.get(p.id)!.length;
    const hit = p.id !== placeId && clusters.find((k) => k.items[0].id !== placeId && Math.hypot(k.x - x, k.y - y) < 54);
    if (hit) { hit.items.push(p); hit.n += n; } else clusters.push({ x, y, items: [p], n });
  }
  const found = places.filter((p) => fold(`${p.label} ${p.region}`).includes(fold(q)));
  const zoomBy = (d: number) => fly(zoomAt(cam.current.z + d, w / 2, h / 2));

  return (
    <div className="map">
      <div ref={el} className="map-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClick={(e) => { if (!g.current.moved && !(e.target as HTMLElement).closest("button")) setPlaceId(null); }}
        onDoubleClick={(e) => { if (window.matchMedia("(pointer: coarse)").matches) return; const r = e.currentTarget.getBoundingClientRect(); fly(zoomAt(cam.current.z + 1, e.clientX - r.left, e.clientY - r.top)); }}>
        {tiles.map((t) => <img key={t.key} className="tile" src={t.url} alt="" draggable={false} style={{ transform: `translate(${t.l}px, ${t.t}px)`, width: t.s + 0.5, height: t.s + 0.5 }}
          onLoad={() => { loaded.current = true; }} onError={(e) => { e.currentTarget.style.visibility = "hidden"; if (!loaded.current) setFailed(true); }} />)}
        {journey && (
          <svg className="route" width={w} height={h} key={journey.id}>
            {journey.legs.map((l) => {
              const a = pt(journey.stops.find((s) => s.id === l.from)!), b = pt(journey.stops.find((s) => s.id === l.to)!);
              const lift = Math.hypot(b.x - a.x, b.y - a.y) * 0.25;
              return <path key={l.from + l.to} className={l.uncertain ? "unsure" : ""} d={`M${a.x} ${a.y}Q${(a.x + b.x) / 2} ${Math.min(a.y, b.y) - lift} ${b.x} ${b.y}`} />;
            })}
            {journey.stops.map((s, i) => { const p = pt(s); return <g key={s.id}><circle cx={p.x} cy={p.y} r="7" className={s.role} /><text x={Math.max(s.label.length * 4 + 10, Math.min(w - s.label.length * 4 - 10, p.x))} y={p.y + (i % 2 ? 24 : -14)}>{s.label}</text></g>; })}
          </svg>
        )}
        {clusters.map((k, i) => {
          const one = k.items.length === 1, p = k.items[0];
          const d = Math.min(48, 28 + Math.sqrt(k.n) * 2);
          const label = p.id === placeId || !clusters.some((o, j) => j !== i && Math.abs(o.x - k.x) < 80 && ((o.y > k.y && o.y - k.y < 44) || (j < i && Math.abs(o.y - k.y) < 70)));
          return (
            <button key={p.id} type="button" className={`pin ${p.id === placeId ? "on" : ""} ${one ? "" : "many"}`} style={{ left: k.x, top: k.y }}
              aria-label={one ? `${p.label}, ${plural(k.n, "person", "people")}` : `${k.items.length} places near ${p.label}`}
              onClick={() => { if (g.current.moved) return; if (one) select(p); else { tapFeedback(); setPlaceId(null); const f = fit(k.items, w, h, 80); fly({ ...f, z: Math.max(f.z, cam.current.z + 1.5) }); } }}>
              <span className="pin-dot" style={{ width: d, height: d }}>{k.n}</span>
              {label && <span className="pin-label" style={{ translate: `${Math.round(Math.max(0, p.label.length * 3.5 + 8 - k.x) - Math.max(0, k.x + p.label.length * 3.5 + 8 - w))}px` }}>{p.label}</span>}
            </button>
          );
        })}
      </div>

      <header className="map-top">
        <div className="tree-bar">
          <button type="button" className="glass pill grow" onClick={() => { setQ(""); setListOpen(true); }}><Icon name="search" size={18} />Find a place<span className="pill-count">{places.length} places</span></button>
          <MenuButton />
        </div>
        <div className="chips" role="group" aria-label="Regions and immigration journeys">
          {w >= 760 ? <button type="button" className="chip glass" aria-pressed={!journey} onClick={reset}>All places</button> : ([["us", "U.S."], ["eu", "Europe"]] as const).map(([r, label]) => (
            <button key={r} type="button" className="chip glass" aria-pressed={!journey && region === r} onClick={() => { tapFeedback(); show(r); }}>{label}</button>
          ))}
          {journeys.map((j) => <button key={j.id} type="button" className="chip glass" aria-pressed={j.id === journeyId} onClick={(e) => { openJourney(j.id); e.currentTarget.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" }); }}><Icon name="route" size={15} />{j.line} migration</button>)}
        </div>
      </header>
      {failed && !loaded.current && <p className="map-status glass">The map can’t load right now. Places still work.</p>}
      <div className={`tree-tools glass ${place || journey ? "hide-sm" : ""}`}>
        <button type="button" className="zoom" aria-label="Zoom in" onClick={() => zoomBy(1)}><Icon name="plus" size={20} /></button>
        <button type="button" className="zoom" aria-label="Zoom out" onClick={() => zoomBy(-1)}><Icon name="minus" size={20} /></button>
        <button type="button" aria-label="Reset map" onClick={reset}><Icon name="expand" size={20} /></button>
      </div>
      {!place && !journey && <span className="attrib">© Esri</span>}

      {(place || journey) && (
        <section className={`map-card ${tall ? "tall" : ""}`} key={placeId ?? journeyId} aria-label={place?.label ?? journey?.title}>
          <div className="map-card-head"
            onTouchStart={(e) => { swipe.current = e.touches[0].clientY; }}
            onTouchEnd={(e) => {
              const d = e.changedTouches[0].clientY - swipe.current;
              if (d < -30) setTall(true);
              else if (d > 40) { if (tall) setTall(false); else if (journey) reset(); else setPlaceId(null); }
            }}>
            <button type="button" className="grab-btn" aria-label={tall ? "Collapse" : "Expand"} aria-expanded={tall} onClick={() => setTall(!tall)}><span className="grabber" /></button>
            <div className="row-text" onClick={() => setTall(!tall)}>
              <h2>{place ? place.label : journey!.title}</h2>
              <p>{place ? `${place.region !== place.label ? `${place.region} · ` : ""}${plural(byPlace.get(place.id)?.length ?? 0, "relative")}` : journey!.years}</p>
            </div>
            <button type="button" className="close-btn" aria-label="Close" onClick={() => (journey ? reset() : setPlaceId(null))}><Icon name="close" size={16} /></button>
          </div>
          <div className="map-card-body">
            {place && <div className="group">{(byPlace.get(place.id) ?? []).map((p) => {
              const here = (raw?: string | null) => Boolean(raw) && p.places.some((x) => x.id === place.id && (x.raw === raw || raw!.includes(x.label)));
              const b = here(p.birth?.place), d = here(p.death?.place);
              const what = (b && d ? "Born and died here" : b ? "Born here" : d ? "Died here" : "") || (here(p.burial?.place) ? "Buried here" : "");
              return <PersonRow key={p.id} person={p} sub={[what, lifespan(p)].filter(Boolean).join(" · ")} />;
            })}</div>}
            {journey && <>
              <ol className="stops">{journey.stops.map((s) => <li key={s.id} className={s.role}>{s.label}</li>)}</ol>
              <div className="prose small">{paragraphs(journey.summary).map((t, i) => <p key={i}>{t}</p>)}</div>
              {journey.legs.some((l) => l.uncertain) && <p className="section-foot">Dashed lines show an approximate route.</p>}
              <Gallery photos={sortPhotos(journeyPhotos(photos, journey.peopleIds)).slice(0, 12)} />
              <Group title="People">{journey.peopleIds.map((id) => people.get(id) && <PersonRow key={id} person={people.get(id)!} />)}</Group>
            </>}
          </div>
        </section>
      )}

      {listOpen && createPortal(
        <Sheet title="Places" full onClose={() => setListOpen(false)}>
          <div className="sheet-sticky"><SearchField value={q} onChange={setQ} placeholder="City, state, or country" /></div>
          {found.length ? <Group title={q ? undefined : "Most relatives first"}>{found.map((p) => <Row key={p.id} title={p.label} sub={p.region !== p.label ? p.region : undefined} value={String(byPlace.get(p.id)!.length)} onClick={() => select(p)} />)}</Group>
            : <Empty icon="pin" title="No places found" text="Try a different spelling." />}
        </Sheet>, document.body)}
    </div>
  );
}
