"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { buildJourneys } from "@/lib/journeys";
import { usePhotoManifest } from "@/lib/photo-store";
import { photoSrc } from "@/lib/photos";
import type { FamilyData, Person } from "@/lib/types";

const TILE = 256;
const MIN_ZOOM = 2;
const MAX_ZOOM = 16;

type View = { lat: number; lng: number; zoom: number };
type ScreenPin = { id: string; x: number; y: number; label: string };

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function lngToWorld(lng: number, zoom: number) {
  return ((lng + 180) / 360) * TILE * 2 ** zoom;
}

function latToWorld(lat: number, zoom: number) {
  const clamped = clamp(lat, -85.05112878, 85.05112878);
  const sin = Math.sin((clamped * Math.PI) / 180);
  return (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * TILE * 2 ** zoom;
}

function worldToLng(x: number, zoom: number) {
  return (x / (TILE * 2 ** zoom)) * 360 - 180;
}

function worldToLat(y: number, zoom: number) {
  const n = Math.PI - (2 * Math.PI * y) / (TILE * 2 ** zoom);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function tileUrl(z: number, x: number, y: number, dark: boolean) {
  const path = dark
    ? "Canvas/World_Dark_Gray_Base/MapServer/tile"
    : "World_Street_Map/MapServer/tile";
  return `https://server.arcgisonline.com/ArcGIS/rest/services/${path}/${z}/${y}/${x}`;
}

function fitPlaces(places: FamilyData["places"], width: number, height: number): View {
  if (!places.length || width < 40 || height < 40) return { lat: 32, lng: -40, zoom: 2.4 };
  let minLat = 90;
  let maxLat = -90;
  let minLng = 180;
  let maxLng = -180;
  for (const place of places) {
    minLat = Math.min(minLat, place.lat);
    maxLat = Math.max(maxLat, place.lat);
    minLng = Math.min(minLng, place.lng);
    maxLng = Math.max(maxLng, place.lng);
  }
  const lat = (minLat + maxLat) / 2;
  const lng = (minLng + maxLng) / 2;
  let zoom = MIN_ZOOM;
  for (let next = MAX_ZOOM; next >= MIN_ZOOM; next -= 0.25) {
    const dx = Math.abs(lngToWorld(maxLng, next) - lngToWorld(minLng, next));
    const dy = Math.abs(latToWorld(minLat, next) - latToWorld(maxLat, next));
    if (dx <= width - 56 && dy <= height - 96) {
      zoom = next;
      break;
    }
  }
  return { lat, lng, zoom };
}

function zoomAround(view: View, nextZoom: number, screenX: number, screenY: number, width: number, height: number): View {
  const zoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
  const worldX = lngToWorld(view.lng, view.zoom) + (screenX - width / 2);
  const worldY = latToWorld(view.lat, view.zoom) + (screenY - height / 2);
  const anchorLat = worldToLat(worldY, view.zoom);
  const anchorLng = worldToLng(worldX, view.zoom);
  const nextX = lngToWorld(anchorLng, zoom) - (screenX - width / 2);
  const nextY = latToWorld(anchorLat, zoom) - (screenY - height / 2);
  return { lat: worldToLat(nextY, zoom), lng: worldToLng(nextX, zoom), zoom };
}

function clusterPins(pins: ScreenPin[], threshold: number) {
  const groups: { x: number; y: number; pins: ScreenPin[] }[] = [];
  for (const pin of pins) {
    const group = groups.find((item) => Math.hypot(item.x - pin.x, item.y - pin.y) < threshold);
    if (group) {
      group.pins.push(pin);
      group.x = group.pins.reduce((sum, item) => sum + item.x, 0) / group.pins.length;
      group.y = group.pins.reduce((sum, item) => sum + item.y, 0) / group.pins.length;
    } else {
      groups.push({ x: pin.x, y: pin.y, pins: [pin] });
    }
  }
  return groups;
}

export function MapView({
  data,
  onOpen,
  photoBase = "",
}: {
  data: FamilyData;
  onOpen: (person: Person) => void;
  photoBase?: string;
}) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<View>({ lat: 32, lng: -40, zoom: 2.4 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; view: View; cx: number; cy: number } | null>(null);
  const pan = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const fitted = useRef(false);

  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View>(viewRef.current);
  const [active, setActive] = useState<string | null>(null);
  const [dark, setDark] = useState(false);
  const [tileErrors, setTileErrors] = useState(0);
  const [tilesLoaded, setTilesLoaded] = useState(0);
  const [journeyId, setJourneyId] = useState<string | null>(null);
  const [routeProgress, setRouteProgress] = useState(1);
  const journeys = useMemo(() => buildJourneys(data), [data]);
  const photos = usePhotoManifest(`${photoBase}/photos/manifest.json`);
  const journey = journeys.find((item) => item.id === journeyId) ?? null;

  const peopleByPlace = useMemo(() => {
    const map = new Map<string, Person[]>();
    for (const person of data.people) {
      if (person.living) continue;
      for (const place of person.places) {
        const list = map.get(place.id) ?? [];
        if (!list.some((item) => item.id === person.id)) list.push(person);
        map.set(place.id, list);
      }
    }
    return map;
  }, [data]);

  useEffect(() => {
    viewRef.current = view;
  }, [view]);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDark(root.classList.contains("dark"));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const node = canvasRef.current;
    if (!node) return;
    const update = () => {
      const width = node.clientWidth;
      const height = node.clientHeight;
      setSize({ width, height });
      if (!fitted.current && width > 40 && height > 40) {
        const next = fitPlaces(data.places, width, height);
        fitted.current = true;
        viewRef.current = next;
        setView(next);
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [data.places]);

  const tileZoom = clamp(Math.floor(view.zoom), MIN_ZOOM, MAX_ZOOM);
  const scale = 2 ** (view.zoom - tileZoom);
  const tiles = useMemo(() => {
    if (size.width < 8 || size.height < 8) return [];
    const centerX = lngToWorld(view.lng, tileZoom);
    const centerY = latToWorld(view.lat, tileZoom);
    const left = centerX - size.width / 2 / scale;
    const top = centerY - size.height / 2 / scale;
    const minX = Math.floor(left / TILE) - 1;
    const maxX = Math.floor((left + size.width / scale) / TILE) + 1;
    const minY = Math.floor(top / TILE) - 1;
    const maxY = Math.floor((top + size.height / scale) / TILE) + 1;
    const next: { key: string; x: number; y: number; left: number; top: number; size: number; url: string }[] = [];
    for (let y = minY; y <= maxY; y += 1) {
      if (y < 0 || y >= 2 ** tileZoom) continue;
      for (let x = minX; x <= maxX; x += 1) {
        const wrapped = ((x % 2 ** tileZoom) + 2 ** tileZoom) % 2 ** tileZoom;
        next.push({
          key: `${tileZoom}-${x}-${y}-${dark ? "d" : "l"}`,
          x: wrapped,
          y,
          left: (x * TILE - left) * scale,
          top: (y * TILE - top) * scale,
          size: TILE * scale,
          url: tileUrl(tileZoom, wrapped, y, dark),
        });
      }
    }
    return next;
  }, [dark, scale, size.height, size.width, tileZoom, view.lat, view.lng]);

  const pins = useMemo(() => {
    if (size.width < 8 || size.height < 8) return [];
    return data.places.map((place) => ({
      id: place.id,
      label: place.label,
      x: lngToWorld(place.lng, view.zoom) - lngToWorld(view.lng, view.zoom) + size.width / 2,
      y: latToWorld(place.lat, view.zoom) - latToWorld(view.lat, view.zoom) + size.height / 2,
    }));
  }, [data.places, size.height, size.width, view.lat, view.lng, view.zoom]);

  const groups = useMemo(() => clusterPins(pins, view.zoom < 6 ? 36 : 22), [pins, view.zoom]);
  const selected = data.places.find((place) => place.id === active) ?? null;
  const people = selected ? peopleByPlace.get(selected.id) ?? [] : [];
  const peopleById = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data]);

  useEffect(() => {
    if (!journey) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setRouteProgress(1);
      return;
    }
    setRouteProgress(0);
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const next = Math.min(1, (now - started) / 1400);
      setRouteProgress(next);
      if (next < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [journey]);

  const routePoints = useMemo(() => {
    if (!journey || size.width < 8) return [];
    return journey.stops.map((stop) => ({
      ...stop,
      x: lngToWorld(stop.lng, view.zoom) - lngToWorld(view.lng, view.zoom) + size.width / 2,
      y: latToWorld(stop.lat, view.zoom) - latToWorld(view.lat, view.zoom) + size.height / 2,
    }));
  }, [journey, size.height, size.width, view.lat, view.lng, view.zoom]);

  function applyView(next: View) {
    viewRef.current = next;
    setView(next);
  }

  function focusPlace(placeId: string) {
    const place = data.places.find((item) => item.id === placeId);
    if (!place) return;
    setActive(placeId);
    applyView({ lat: place.lat, lng: place.lng, zoom: Math.max(viewRef.current.zoom, 8) });
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    moved.current = false;
    if (pointers.current.size === 1) pan.current = { x: event.clientX, y: event.clientY };
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = {
        dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        view: viewRef.current,
        cx: (a.x + b.x) / 2,
        cy: (a.y + b.y) / 2,
      };
      pan.current = null;
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Some touch streams end before the pointer can be captured.
    }
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;

    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const cx = (a.x + b.x) / 2;
      const cy = (a.y + b.y) / 2;
      const nextZoom = pinch.current.view.zoom + Math.log2(dist / pinch.current.dist);
      const zoomed = zoomAround(pinch.current.view, nextZoom, pinch.current.cx - rect.left, pinch.current.cy - rect.top, rect.width, rect.height);
      const panX = cx - pinch.current.cx;
      const panY = cy - pinch.current.cy;
      applyView({
        zoom: zoomed.zoom,
        lng: worldToLng(lngToWorld(zoomed.lng, zoomed.zoom) - panX, zoomed.zoom),
        lat: worldToLat(latToWorld(zoomed.lat, zoomed.zoom) - panY, zoomed.zoom),
      });
      moved.current = true;
      return;
    }

    if (pan.current && pointers.current.size === 1) {
      const dx = event.clientX - pan.current.x;
      const dy = event.clientY - pan.current.y;
      if (!moved.current && Math.hypot(dx, dy) < 6) return;
      moved.current = true;
      const current = viewRef.current;
      applyView({
        zoom: current.zoom,
        lng: worldToLng(lngToWorld(current.lng, current.zoom) - dx, current.zoom),
        lat: worldToLat(latToWorld(current.lat, current.zoom) - dy, current.zoom),
      });
      pan.current = { x: event.clientX, y: event.clientY };
    }
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (pointers.current.size === 1) {
      const remaining = [...pointers.current.values()][0];
      pan.current = remaining ? { x: remaining.x, y: remaining.y } : null;
    }
    if (pointers.current.size === 0) pan.current = null;
  }

  function onWheel(event: React.WheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nextZoom = viewRef.current.zoom + (event.deltaY > 0 ? -0.35 : 0.35);
    applyView(zoomAround(viewRef.current, nextZoom, event.clientX - rect.left, event.clientY - rect.top, rect.width, rect.height));
  }

  return (
    <div className="map-view">
      <div
        ref={canvasRef}
        className="map-canvas"
        data-zoom={view.zoom.toFixed(2)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        {tiles.map((tile) => (
          <img
            key={tile.key}
            className="map-tile"
            src={tile.url}
            alt=""
            draggable={false}
            style={{ left: tile.left, top: tile.top, width: tile.size, height: tile.size }}
            onLoad={() => setTilesLoaded((count) => count + 1)}
            onError={() => setTileErrors((count) => count + 1)}
          />
        ))}
        {groups.map((group) => {
          if (group.pins.length > 1) {
            return (
              <button
                key={group.pins.map((pin) => pin.id).join("-")}
                className="pin cluster"
                style={{ left: group.x, top: group.y }}
                type="button"
                aria-label={`${group.pins.length} places`}
                onClick={() => {
                  const rect = canvasRef.current?.getBoundingClientRect();
                  if (!rect) return;
                  applyView(zoomAround(viewRef.current, viewRef.current.zoom + 1.4, group.x, group.y, rect.width, rect.height));
                }}
              >
                <span className="pin-count">{group.pins.length}</span>
              </button>
            );
          }
          const pin = group.pins[0];
          return (
            <button
              key={pin.id}
              className={`pin ${active === pin.id ? "active" : ""}`}
              style={{ left: pin.x, top: pin.y }}
              type="button"
              aria-label={pin.label}
              onClick={() => setActive(pin.id)}
            >
              <span className="pin-dot" />
              {active === pin.id && <span className="pin-label">{pin.label}</span>}
            </button>
          );
        })}
        {routePoints.length > 1 && (
          <svg className="journey-route" width={size.width} height={size.height}>
            {journey?.legs.map((leg, index) => {
              const from = routePoints.find((point) => point.id === leg.from);
              const to = routePoints.find((point) => point.id === leg.to);
              if (!from || !to) return null;
              const shown = routeProgress >= (index + 1) / (journey.legs.length || 1) || routeProgress > index / journey.legs.length;
              if (!shown && routeProgress < 1) return null;
              return (
                <line
                  key={`${leg.from}-${leg.to}`}
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke={leg.uncertain ? "rgba(180, 90, 20, 0.9)" : "rgba(0, 122, 255, 0.9)"}
                  strokeWidth="3"
                  strokeDasharray={leg.uncertain ? "7 6" : undefined}
                  strokeLinecap="round"
                />
              );
            })}
            {routePoints.map((point) => (
              <g key={point.id}>
                <circle cx={point.x} cy={point.y} r="6" fill="#fff" stroke="#007aff" strokeWidth="2" />
              </g>
            ))}
          </svg>
        )}
        <div className="map-tools">
          <button className="icon-btn" type="button" aria-label="Zoom in" onClick={() => applyView({ ...viewRef.current, zoom: clamp(viewRef.current.zoom + 1, MIN_ZOOM, MAX_ZOOM) })}>
            +
          </button>
          <button className="icon-btn" type="button" aria-label="Zoom out" onClick={() => applyView({ ...viewRef.current, zoom: clamp(viewRef.current.zoom - 1, MIN_ZOOM, MAX_ZOOM) })}>
            −
          </button>
        </div>
        <p className="map-attrib">Tiles © Esri</p>
        {tileErrors > 0 && tilesLoaded === 0 && (
          <p className="map-status">Map tiles could not load. Place pins are still shown.</p>
        )}
      </div>

      <div className="map-places journey-chips">
        {journeys.map((item) => (
          <button
            key={item.id}
            className={`chip ${journeyId === item.id ? "active" : ""}`}
            type="button"
            onClick={() => {
              setJourneyId(item.id);
              setActive(null);
              const width = canvasRef.current?.clientWidth ?? size.width;
              const height = canvasRef.current?.clientHeight ?? size.height;
              applyView(
                fitPlaces(
                  item.stops.map((stop) => ({ id: stop.id, label: stop.label, region: "", lat: stop.lat, lng: stop.lng })),
                  width,
                  Math.max(180, height * 0.48),
                ),
              );
            }}
          >
            {item.line}
          </button>
        ))}
      </div>

      <div className="map-places">
        {data.places.map((place) => (
          <button
            key={place.id}
            className={`chip ${active === place.id ? "active" : ""}`}
            type="button"
            onClick={() => focusPlace(place.id)}
          >
            {place.label}
          </button>
        ))}
      </div>

      {journey && (
        <div className="map-card inset-group journey-card">
          <h3>{journey.title}</h3>
          <p className="hint inset-copy">{journey.years}</p>
          <p className="story inset-copy">{journey.stops.map((stop) => stop.label).join(" → ")}</p>
          <p className="hint inset-copy">Dashed legs are uncertain in the family records. No arrival port is drawn unless the data names one.</p>
          {journey.peopleIds.map((id) => {
            const person = peopleById.get(id);
            if (!person) return null;
            return (
              <button key={id} className="inset-row" type="button" onClick={() => onOpen(person)}>
                <span>{person.displayName}</span>
                <small>{person.living ? "Living" : person.birthYear ?? ""}</small>
              </button>
            );
          })}
          <div className="journey-photos">
            {photos.filter((photo) => photo.personIds.some((id) => journey.peopleIds.includes(id)) && /place|ship|ancestor|portrait/.test(photo.kind)).length === 0 ? (
              <p className="hint inset-copy">Place, ship, and ancestor photos will appear here when they are added.</p>
            ) : (
              photos
                .filter((photo) => photo.personIds.some((id) => journey.peopleIds.includes(id)))
                .map((photo) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={photo.file} src={photoSrc(photo.file, photoBase)} alt={photo.caption} loading="lazy" decoding="async" />
                ))
            )}
          </div>
        </div>
      )}

      {selected && !journey && (
        <div className="map-card inset-group place-people">
          <h3>{selected.label}</h3>
          {people.length === 0 ? (
            <p className="hint inset-copy">No deceased relatives are listed for this place.</p>
          ) : (
            people.map((person) => (
              <button key={person.id} className="inset-row" type="button" onClick={() => onOpen(person)}>
                <span className={person.nameUnknown ? "unknown" : undefined}>{person.displayName}</span>
                <small>{person.places.find((place) => place.id === selected.id)?.raw}</small>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
