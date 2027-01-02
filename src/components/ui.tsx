"use client";
/* eslint-disable @next/next/no-img-element */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { connect, myLabel } from "@/lib/connection";
import { cap, curly, initials, lifespan } from "@/lib/format";
import { useBackClose } from "@/lib/nav";
import { prefersReducedMotion, tapFeedback } from "@/lib/haptics";
import { PHOTOS } from "@/lib/photo-store";
import { avatarSrc, primaryPortrait } from "@/lib/photos";
import type { FamilyData, Person } from "@/lib/types";

export type App = {
  data: FamilyData;
  people: Map<string, Person>;
  me: Person | null;
  open: (p: Person) => void;
  focus: (p: Person) => void;
  related: (a?: string | null, b?: string | null) => void;
  pickMe: () => void;
  fix: (p?: Person | null) => void;
  print: (p?: Person | null) => void;
  menu: () => void;
  showPlace: (id: string) => void;
  toast: (text: string) => void;
};

export const AppContext = createContext<App>(null as unknown as App);
export const useApp = () => useContext(AppContext);
export const usePhotos = () => PHOTOS;

const ICONS: Record<string, string> = {
  tree: "M9.5 3.5h5v4h-5zM3.5 16.5h5v4h-5zM15.5 16.5h5v4h-5zM12 7.5V12M6 16.5V12h12v4.5",
  book: "M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5zm0 0v13",
  clock: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2",
  map: "M9 5 3.5 7v12L9 17l6 2 5.5-2V5L15 7zM9 5v12M15 7v12",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20",
  person: "M12 4a3.8 3.8 0 1 0 0 7.6A3.8 3.8 0 0 0 12 4zM4.8 20c.8-3.6 3.6-5.5 7.2-5.5s6.4 1.9 7.2 5.5",
  close: "M6.5 6.5l11 11M17.5 6.5l-11 11",
  back: "M14.5 5 7.5 12l7 7",
  next: "M9.5 5.5 16 12l-6.5 6.5",
  down: "M6 9.5l6 6 6-6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  share: "M12 14.5V3.5M8 7.5l4-4 4 4M8.5 10.5H7a1.5 1.5 0 0 0-1.5 1.5v7A1.5 1.5 0 0 0 7 20.5h10a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-1.5",
  link: "M6 4a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM18 15a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM8.5 6.5H15a2.75 2.75 0 0 1 0 5.5H9a2.75 2.75 0 0 0 0 5.5h6.5",
  print: "M7 9V4h10v5M7 17H5a1.5 1.5 0 0 1-1.5-1.5v-5A1.5 1.5 0 0 1 5 9h14a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 19 17h-2M7 14h10v6H7z",
  edit: "M4.5 19.5l1-4L16 5a2.1 2.1 0 0 1 3 3L8.5 18.5zM14 7l3 3",
  target: "M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM12 2.5V5M12 19v2.5M2.5 12H5M19 12h2.5M12 10.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  focus: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16",
  check: "M5 12.5l4.5 4.5L19 7.5",
  out: "M8 16 16.5 7.5M9.5 7.5h7v7",
  pin: "M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11zM12 7.8a2.2 2.2 0 1 0 0 4.4 2.2 2.2 0 0 0 0-4.4z",
  swap: "M8 4v16M4.5 7.5 8 4l3.5 3.5M16 20V4M12.5 16.5 16 20l3.5-3.5",
  heart: "M12 19.5S4 14.8 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3c0 5.5-8 10.2-8 10.2z",
  globe: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c2.5 2.5 3.5 5.5 3.5 8.5s-1 6-3.5 8.5c-2.5-2.5-3.5-5.5-3.5-8.5s1-6 3.5-8.5z",
  list: "M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01",
  moon: "M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z",
  info: "M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 11v5.5M12 7.8h.01",
  route: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6h7.5a3 3 0 0 1 0 6h-7a3 3 0 0 0 0 6H16",
  layers: "M12 4 3.5 8.5 12 13l8.5-4.5zM3.5 12.5 12 17l8.5-4.5M3.5 16.5 12 21l8.5-4.5",
  more: "M6 12h.01M12 12h.01M18 12h.01",
  copy: "M9 9h10v11H9zM15 9V4H5v11h4",
  filter: "M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4z",
  up: "M6 14.5l6-6 6 6",
  people: "M9 5a3.3 3.3 0 1 0 0 6.6A3.3 3.3 0 0 0 9 5zM3 19.5c.6-3.3 2.9-5 6-5s5.4 1.7 6 5M15.5 5.3a3.3 3.3 0 0 1 0 6M17.5 14.8c2 .6 3.1 2.2 3.5 4.7",
  image: "M5 4.5h14a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18V6A1.5 1.5 0 0 1 5 4.5zM3.5 16l5-5 4.5 4.5 2.5-2.5 5 5M15.5 8.5h.01",
  download: "M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14",
  send: "M20.5 3.5 10 14M20.5 3.5 14 20.5l-4-6.5-6.5-4z",
};

export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3.2 : 1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

// Loads right away (native lazy loading can stall inside transformed or nested scrollers) and retries a failed load.
// Key it by src so a new photo starts fresh.
export function Photo({ src, alt, style, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { src: string; alt: string }) {
  const [tries, setTries] = useState(0);
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    if (!waiting || tries >= 3) return;
    const t = window.setTimeout(() => { setWaiting(false); setTries(tries + 1); }, 700 * 2 ** tries);
    return () => window.clearTimeout(t);
  }, [waiting, tries]);
  return <img loading="eager" {...rest} alt={alt} src={tries ? `${src}?retry=${tries}` : src} style={waiting ? { ...style, visibility: "hidden" } : style} onError={() => setWaiting(true)} />;
}

export function Avatar({ person, size = 40 }: { person: Person; size?: number }) {
  const portrait = primaryPortrait(usePhotos(), person.id);
  const src = portrait ? avatarSrc(portrait, BASE_PATH) : "";
  return (
    <span className={`avatar ${person.side}`} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {initials(person)}
      {src && <Photo key={src} src={src} alt="" draggable={false} />}
    </span>
  );
}

export function useSubtitle() {
  const { data, me } = useApp();
  return (p: Person) => {
    const mine = me ? myLabel(data, me, p.id).replace(/, through .*$/, "") : "";
    const years = lifespan(p).replace("–", "–\u2060");
    const about = p.relationship?.split(";")[0] ?? "";
    if (me && mine && (mine.startsWith("Related through") || mine.length > 34)) {
      const brief = connect(data, me.id, p.id).brief;
      return [brief && brief.length <= 40 ? brief : mine, years].filter(Boolean).join(" · ");
    }
    if (!mine) return [years, curly(about)].filter(Boolean).join(" · ");
    return [cap(mine.replace(/^Your /, "")), years].filter(Boolean).join(" · ");
  };
}

export function PersonRow({ person, sub, onPick, trail, fixed }: { person: Person; sub?: string; onPick?: (p: Person) => void; trail?: ReactNode; fixed?: boolean }) {
  const { open } = useApp();
  const subtitle = useSubtitle();
  const text = sub ?? subtitle(person);
  const body = (
    <>
      <Avatar person={person} />
      <span className="row-text">
        <span className={`row-title ${person.nameUnknown ? "muted" : ""}`}>{curly(person.displayName)}</span>
        {text && <span className="row-sub">{text}</span>}
      </span>
    </>
  );
  if (fixed) return <div className="row person-row">{body}</div>;
  return (
    <button type="button" className="row person-row" onClick={() => { tapFeedback(); (onPick ?? open)(person); }}>
      {body}
      {trail ?? <Icon name="next" size={16} />}
    </button>
  );
}

export function Row({ icon, tint, title, sub, value, onClick, href }: { icon?: string; tint?: string; title: string; sub?: string; value?: string; onClick?: () => void; href?: string }) {
  const body = (
    <>
      {icon && <span className="row-icon" style={tint ? { background: tint } : undefined}><Icon name={icon} size={18} /></span>}
      <span className="row-text">
        <span className="row-title">{title}</span>
        {sub && <span className="row-sub wrap">{sub}</span>}
      </span>
      {value && <span className="row-value">{value}</span>}
      {(onClick || href) && <Icon name={href ? "out" : "next"} size={16} />}
    </>
  );
  const cls = `row ${icon ? "has-icon" : ""}`;
  if (href) return <a className={cls} href={href} target="_blank" rel="noreferrer">{body}</a>;
  if (onClick) return <button type="button" className={cls} onClick={onClick}>{body}</button>;
  return <div className={cls}>{body}</div>;
}

export function Group({ title, foot, children, id }: { title?: string; foot?: string; children: ReactNode; id?: string }) {
  return (
    <section className="section" id={id}>
      {title && <h3 className="section-title">{title}</h3>}
      <div className="group">{children}</div>
      {foot && <p className="section-foot">{foot}</p>}
    </section>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  const i = Math.max(0, options.findIndex(([id]) => id === value));
  return (
    <div className="seg" role="radiogroup" aria-label={label} style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }}>
      <span className="seg-thumb" style={{ width: `calc((100% - var(--pad, 4px)) / ${options.length})`, transform: `translateX(${i * 100}%)` }} />
      {options.map(([id, text]) => (
        <button key={id} type="button" role="radio" aria-checked={id === value} onClick={() => { if (id !== value) { tapFeedback(); onChange(id); } }}>{text}</button>
      ))}
    </div>
  );
}

export function Chips<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="chips" role="group" aria-label={label}>
      {options.map(([id, text]) => (
        <button key={id} type="button" className="chip" aria-pressed={id === value} onClick={(e) => { tapFeedback(); onChange(id); e.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); }}>{text}</button>
      ))}
    </div>
  );
}

export function SearchField({ value, onChange, placeholder, autoFocus, onEnter }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean; onEnter?: () => void }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus({ preventScroll: true });
  }, [autoFocus]);
  return (
    <div className="search">
      <Icon name="search" size={18} />
      <input ref={ref} type="search" enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} value={value} placeholder={placeholder} aria-label={placeholder}
        onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.currentTarget.blur(); onEnter?.(); } }} />
      {value && <button type="button" aria-label="Clear search" onClick={() => { onChange(""); ref.current?.focus(); }}><Icon name="close" size={12} /></button>}
    </div>
  );
}

export function Empty({ icon, title, text, children }: { icon: string; title: string; text: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={40} />
      <strong>{title}</strong>
      <p>{text}</p>
      {children}
    </div>
  );
}

export function MenuButton() {
  const { me, menu } = useApp();
  return (
    <button type="button" className="menu-btn" aria-label="You and settings" onClick={menu}>
      {me ? <Avatar person={me} size={34} /> : <span className="menu-anon"><Icon name="person" size={20} /></span>}
    </button>
  );
}

// Swipe in from the left edge to go back, for the installed app where the browser has no gesture of its own.
function useEdgeSwipe(ref: React.RefObject<HTMLElement | null>, onBack?: () => void) {
  const latest = useRef(onBack);
  latest.current = onBack;
  const on = Boolean(onBack);
  useEffect(() => {
    const el = ref.current;
    if (!on || !el || !window.matchMedia("(display-mode: standalone)").matches) return;
    let x0 = 0, y0 = 0, live = false;
    const ts = (e: TouchEvent) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; live = x0 < 28 && !(e.target as HTMLElement).closest(".no-drag, .chips"); };
    const te = (e: TouchEvent) => {
      const t = e.changedTouches[0];
      if (live && t.clientX - x0 > 70 && Math.abs(t.clientY - y0) < 60) latest.current?.();
      live = false;
    };
    el.addEventListener("touchstart", ts, { passive: true });
    el.addEventListener("touchend", te, { passive: true });
    return () => { el.removeEventListener("touchstart", ts); el.removeEventListener("touchend", te); };
  }, [ref, on]);
}

export function Page({ title, sub, onBack, action, sticky, children }: { title: string; sub?: string; onBack?: () => void; action?: ReactNode; sticky?: ReactNode; children: ReactNode }) {
  const [scrolled, setScrolled] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEdgeSwipe(ref, onBack);
  const side = action ?? <MenuButton />;
  return (
    <div ref={ref} className={`page ${onBack ? "pushed" : ""} ${sticky ? "has-sticky" : ""}`} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 44)}>
      <header className={`navbar ${scrolled ? "scrolled" : ""}`}>
        <div className="navbar-side">
          {onBack && <button type="button" className="nav-back" onClick={onBack}><Icon name="back" size={22} />Back</button>}
        </div>
        <span className="navbar-title" aria-hidden="true">{title}</span>
        <div className="navbar-side end" inert={!onBack && !scrolled}>{side}</div>
      </header>
      <div className="page-body">
        <div className="title-row">
          <div className="row-text">
            <h1 className={`large-title ${title.length > 16 ? "long" : ""}`}>{title}</h1>
            {sub && <p className="page-sub">{sub}</p>}
          </div>
          {!onBack && side}
        </div>
        {sticky && <div className="page-sticky">{sticky}</div>}
        {children}
      </div>
    </div>
  );
}

export function Sheet({ title, onClose, full, back, action, children, footer, scrollKey, depth = 0, hideTitle, routed }: {
  title: string; onClose: () => void; full?: boolean; back?: { label: string; go: () => void }; action?: ReactNode; children: ReactNode; footer?: ReactNode; scrollKey?: string; depth?: number; hideTitle?: boolean; routed?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const done = useRef(onClose);
  done.current = onClose;
  const gone = useRef(false);

  const close = useCallback(() => {
    if (gone.current) return;
    gone.current = true;
    if (prefersReducedMotion()) return done.current();
    if (ref.current) ref.current.style.transform = "";
    setClosing(true);
    window.setTimeout(() => done.current(), 220);
  }, []);

  useBackClose(close, !routed);
  useEdgeSwipe(ref, back?.go);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    if (!ref.current?.contains(prev)) ref.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      const all = document.querySelectorAll(".sheet");
      if (e.key === "Escape" && all[all.length - 1] === ref.current) close();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (prev && document.contains(prev) && prev.tagName !== "INPUT") prev.focus({ preventScroll: true });
    };
  }, [close]);

  // Going back inside a sheet returns to where the reader left off.
  const spots = useRef(new Map<string, number>());
  const last = useRef({ key: scrollKey, depth });
  useLayoutEffect(() => {
    const el = body.current;
    if (!el || !scrollKey) return;
    const top = depth < last.current.depth ? spots.current.get(scrollKey) ?? 0 : 0;
    el.scrollTop = top;
    setScrolled(top > (hideTitle ? 150 : 4));
    last.current = { key: scrollKey, depth };
  }, [scrollKey, depth, hideTitle]);

  useEffect(() => {
    const el = ref.current!;
    let start = 0, startX = 0, t = 0, dy = 0, active = false, dragging = false;
    const begin = (x: number, y: number, target: EventTarget | null) => {
      const node = target as HTMLElement;
      active = !node.closest("input, textarea, .no-drag") && (!body.current?.contains(node) || body.current.scrollTop <= 0);
      dragging = false; start = y; startX = x; t = performance.now(); dy = 0;
    };
    const move = (x: number, y: number, e: Event) => {
      if (!active) return;
      dy = y - start;
      if (!dragging) {
        if (dy < -6 || Math.abs(x - startX) > 12) { active = false; return; }
        if (dy < 8) return;
        dragging = true;
        el.style.transition = "none";
        el.style.animation = "none";
      }
      if (e.cancelable) e.preventDefault();
      el.style.transform = `translateY(${Math.max(0, dy)}px)`;
    };
    const end = () => {
      if (!dragging) return;
      dragging = active = false;
      el.style.transition = "";
      if (dy > 120 || (dy > 30 && dy / (performance.now() - t) > 0.6)) close();
      else el.style.transform = "";
    };
    const ts = (e: TouchEvent) => begin(e.touches[0].clientX, e.touches[0].clientY, e.target);
    const tm = (e: TouchEvent) => move(e.touches[0].clientX, e.touches[0].clientY, e);
    const md = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest(".sheet-head") || (e.target as HTMLElement).closest("button")) return;
      begin(e.clientX, e.clientY, e.target);
      const mm = (ev: MouseEvent) => move(e.clientX, ev.clientY, ev);
      const mu = () => { end(); window.removeEventListener("mousemove", mm); window.removeEventListener("mouseup", mu); };
      window.addEventListener("mousemove", mm);
      window.addEventListener("mouseup", mu);
    };
    el.addEventListener("touchstart", ts, { passive: true });
    el.addEventListener("touchmove", tm, { passive: false });
    el.addEventListener("touchend", end);
    el.addEventListener("touchcancel", end);
    el.addEventListener("mousedown", md);
    return () => {
      el.removeEventListener("touchstart", ts);
      el.removeEventListener("touchmove", tm);
      el.removeEventListener("touchend", end);
      el.removeEventListener("touchcancel", end);
      el.removeEventListener("mousedown", md);
    };
  }, [close]);

  return (
    <div className={`sheet-layer ${closing ? "closing" : ""}`}>
      <div className="scrim" onClick={close} />
      <div ref={ref} className={`sheet ${full ? "full" : ""} ${footer ? "has-foot" : ""} ${routed ? "hero-sheet" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className={`sheet-head ${scrolled ? "scrolled" : ""} ${action ? "two" : ""}`}>
          <span className="grabber" />
          <div className="navbar-side">
            {back && <button type="button" className="nav-back" onClick={back.go}><Icon name="back" size={20} /><span>{back.label}</span></button>}
          </div>
          <h2 className={hideTitle && !scrolled ? "hidden-title" : ""}>{title}</h2>
          <div className="navbar-side end">
            {action}
            <button type="button" className="close-btn" aria-label="Close" onClick={close}><Icon name="close" size={16} /></button>
          </div>
        </div>
        <div ref={body} className="sheet-body" onScroll={(e) => {
          const top = e.currentTarget.scrollTop;
          if (scrollKey) spots.current.set(scrollKey, top);
          setScrolled(top > (hideTitle ? 150 : 4));
        }}>{children}</div>
        {footer && <div className="sheet-foot">{footer}</div>}
      </div>
    </div>
  );
}

export async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(area);
    area.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    area.remove();
    return ok;
  }
}

export function useShare() {
  const { toast } = useApp();
  return async (url: string, title: string) => {
    tapFeedback();
    if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title, url });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
      }
    }
    if (await copyText(url)) toast("Link copied");
    else window.prompt("Copy this link", url);
  };
}
