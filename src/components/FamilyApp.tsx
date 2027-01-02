"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FixSheet, MeSheet, MenuSheet, type Theme } from "./Extras";
import { PersonSheet } from "./PersonSheet";
import { RelatedView } from "./RelatedView";
import { SearchView } from "./SearchView";
import { StoriesView } from "./StoriesView";
import { TreeCanvas } from "./TreeCanvas";
import { AppContext, Icon, type App } from "./ui";
import { casualName } from "@/lib/kinship";
import { withBase } from "@/lib/base-path";
import { store } from "@/lib/format";
import { tapFeedback } from "@/lib/haptics";
import { planReveal } from "@/lib/layout";
import { useMe } from "@/lib/me";
import { useHistorySync, type NavExtra, type NavRoute, type NavTree, type NavView } from "@/lib/nav";
import type { FamilyData, Person } from "@/lib/types";

const loading = () => <div className="loading" aria-label="Loading"><span /></div>;
const MapView = dynamic(() => import("./MapView").then((m) => m.MapView), { ssr: false, loading });
const TimelineView = dynamic(() => import("./TimelineView").then((m) => m.TimelineView), { ssr: false, loading });
const PosterSheet = dynamic(() => import("./PosterSheet").then((m) => m.PosterSheet), { ssr: false });

type Tab = Exclude<NavView, "related">;
const TABS: [Tab, string, string][] = [["tree", "Tree", "tree"], ["stories", "Stories", "book"], ["timeline", "Timeline", "clock"], ["map", "Map", "map"], ["search", "Search", "search"]];

type Modal = { kind: "me" } | { kind: "menu" } | { kind: "fix"; person: Person | null } | { kind: "print"; id: string | null } | null;

export function FamilyApp({ initialData: data }: { initialData: FamilyData }) {
  const people = useMemo(() => new Map(data.people.map((p) => [p.id, p])), [data]);
  const meId = useMe();
  const me = meId ? people.get(meId) ?? null : null;
  const [tab, setTab] = useState<Tab>("tree");
  const [seen, setSeen] = useState<Set<Tab>>(new Set(["tree"]));
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [pair, setPair] = useState<[string | null, string | null]>([null, null]);
  const [tree, setTree] = useState<NavTree>("");
  const [branches, setBranches] = useState<Set<string>>(new Set());
  const [families, setFamilies] = useState<Set<string>>(new Set());
  const [trail, setTrail] = useState<string[]>([]);
  const [walk, setWalk] = useState<string[]>([]);
  const [center, setCenter] = useState<{ id: string; n: number; branch?: string } | null>(null);
  const [place, setPlace] = useState<{ id: string; n: number } | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [toastText, setToastText] = useState("");
  const [theme, setTheme] = useState<Theme>("auto");
  const [update, setUpdate] = useState(false);
  const timer = useRef(0);
  const stage = useRef<HTMLElement>(null);

  const focusId = trail[trail.length - 1] ?? null;
  const personId = walk[walk.length - 1] ?? null;
  const person = personId ? people.get(personId) ?? null : null;

  useEffect(() => {
    const saved = store("theme");
    if (saved === "dark" || saved === "light") setTheme(saved);
  }, []);
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const saved = store("theme") ?? theme;
      const dark = saved === "dark" || (saved !== "light" && media.matches);
      document.documentElement.classList.toggle("dark", dark);
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? "#000000" : "#f2f2f7"));
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const had = Boolean(navigator.serviceWorker.controller);
    const onChange = () => { if (had) setUpdate(true); };
    navigator.serviceWorker.addEventListener("controllerchange", onChange);
    void navigator.serviceWorker.register(withBase("/sw.js"), { scope: withBase("/") }).catch(() => {});
    const onVisible = () => {
      if (document.visibilityState === "visible") void navigator.serviceWorker.getRegistration().then((r) => r?.update()).catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    document.title = person ? `${casualName(person)} · Family Tree` : "Lampe & Lipton Family Tree";
  }, [person]);

  const show = useCallback((next: Tab) => {
    setTab(next);
    setSeen((s) => (s.has(next) ? s : new Set(s).add(next)));
  }, []);
  const centerOn = (id: string) => setCenter((c) => ({ id, n: (c?.n ?? 0) + 1 }));

  function applyRoute(next: NavRoute, saved: NavExtra | null) {
    const rel = next.view === "related";
    setRelatedOpen(rel);
    show(rel ? ((saved?.tab as Tab) ?? "tree") : (next.view as Tab));
    if (rel) setPair([next.a, next.b]);
    setModal(null);
    const id = next.person;
    setWalk((w) => (!id ? [] : w[w.length - 2] === id ? w.slice(0, -1) : w[w.length - 1] === id ? w : [id]));
    if (next.view !== "tree") return;
    setTrail(next.focus ? (saved?.trail.length ? saved.trail : [next.focus]) : []);
    if (next.focus) {
      if (saved) setTree(saved.tree);
      return;
    }
    setTree(next.tree);
    const reveal = !saved && id && !next.tree ? planReveal(data, id, "direct", null) : null;
    setBranches(new Set(saved?.branches ?? reveal?.branches ?? []));
    setFamilies(new Set(saved?.families ?? reveal?.families ?? []));
    if (!saved && id) centerOn(id);
  }

  useHistorySync(
    { view: relatedOpen ? "related" : tab, tree, focus: focusId, person: personId, a: pair[0], b: pair[1] },
    { tab, trail, branches: [...branches], families: [...families], tree },
    (id) => people.has(id),
    applyRoute,
  );

  const focus = (p: Person) => {
    setModal(null);
    setWalk([]);
    setRelatedOpen(false);
    show("tree");
    setTrail((t) => [...t.filter((id) => id !== p.id), p.id].slice(-8));
  };
  const app: App = {
    data, people, me, focus,
    open: (p) => { setModal(null); setWalk((w) => (w[w.length - 1] === p.id ? w : [...w, p.id])); },
    related: (a = null, b = null) => { setModal(null); setWalk([]); setPair([a, b]); setRelatedOpen(true); },
    pickMe: () => setModal({ kind: "me" }),
    fix: (p = null) => setModal({ kind: "fix", person: p }),
    print: (p = null) => setModal({ kind: "print", id: p?.id ?? focusId }),
    menu: () => setModal({ kind: "menu" }),
    showPlace: (id) => { setWalk([]); setRelatedOpen(false); show("map"); setPlace((c) => ({ id, n: (c?.n ?? 0) + 1 })); },
    toast: (text) => {
      setToastText(text);
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setToastText(""), 2200);
    },
  };

  function selectTab(next: Tab) {
    tapFeedback();
    if (next === tab && !relatedOpen) {
      const page = stage.current?.querySelector(".layer.active .page");
      if (page && page.scrollTop > 0) page.scrollTo({ top: 0, behavior: "smooth" });
      else if (next === "search" && !page?.classList.contains("pushed")) stage.current?.querySelector<HTMLInputElement>(".layer.active input")?.focus();
      else window.dispatchEvent(new CustomEvent("family-reselect", { detail: next }));
      return;
    }
    setRelatedOpen(false);
    show(next);
  }

  const backTo = walk.length > 1 ? people.get(walk[walk.length - 2]) : undefined;
  const closeModal = () => setModal(null);
  const views: Record<Tab, React.ReactNode> = {
    tree: (
      <TreeCanvas
        tree={tree} branches={branches} families={families} trail={trail} center={center} selected={personId}
        onTree={(t) => { setTree(t); setBranches(new Set()); setFamilies(new Set()); setTrail([]); }}
        onExpand={(id) => setFamilies((f) => new Set(f).add(id))}
        onFocus={(id) => { const p = people.get(id); if (p) focus(p); }}
        onBack={() => setTrail((t) => t.slice(0, -1))}
        onExit={() => {
          if (focusId && !tree) {
            const reveal = planReveal(data, focusId, "direct", null);
            if (reveal.branches.size) { setBranches(new Set([...branches, ...reveal.branches])); setFamilies(new Set([...families, ...reveal.families])); }
          }
          if (focusId) centerOn(focusId);
          setTrail([]);
        }}
      />
    ),
    stories: <StoriesView />,
    timeline: <TimelineView />,
    map: <MapView target={place} />,
    search: (
      <SearchView onBranch={(b) => {
        setTree(""); setTrail([]); setFamilies(new Set()); setBranches(new Set([b]));
        const first = data.people.find((p) => p.branch === b && !p.directLine && !p.hideFromTree);
        if (first) setCenter((c) => ({ id: first.id, n: (c?.n ?? 0) + 1, branch: b }));
        show("tree");
      }} />
    ),
  };

  return (
    <AppContext.Provider value={app}>
      <div className={`app ${person || (modal && modal.kind !== "menu") ? "stacked" : ""}`}>
        <main className="stage" ref={stage} inert={Boolean(person || modal)}>
          {TABS.map(([id]) => seen.has(id) && (
            <div key={id} className={`layer ${id === tab && !relatedOpen ? "active" : ""}`} inert={id !== tab || relatedOpen}>{views[id]}</div>
          ))}
          {relatedOpen && (
            <div className="layer active push">
              <RelatedView aId={pair[0]} bId={pair[1]} onChange={(a, b) => setPair([a, b])} onBack={() => setRelatedOpen(false)} />
            </div>
          )}
        </main>
        <nav className="tabbar" aria-label="Sections" inert={Boolean(person || modal)}>
          <span className="tab-thumb" style={{ transform: `translateX(${TABS.findIndex(([id]) => id === tab) * 100}%)` }} />
          {TABS.map(([id, label, icon]) => (
            <button key={id} type="button" aria-current={id === tab ? "page" : undefined} onClick={() => selectTab(id)}>
              <Icon name={icon} size={24} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
        {person && (
          <PersonSheet person={person} depth={walk.length} back={backTo ? { label: backTo.shortName, go: () => window.history.back() } : undefined}
            onClose={() => { if (tab === "tree" && !focusId && !relatedOpen) centerOn(person.id); setWalk([]); }} />
        )}
        {modal?.kind === "menu" && <MenuSheet theme={theme} onTheme={(t) => { store("theme", t === "auto" ? null : t); setTheme(t); }} onClose={closeModal} />}
        {modal?.kind === "me" && <MeSheet onClose={closeModal} onPicked={(p) => { closeModal(); app.toast(`Viewing as ${p.shortName}`); if (!person) focus(p); }} />}
        {modal?.kind === "fix" && <FixSheet person={modal.person} onClose={closeModal} />}
        {modal?.kind === "print" && <PosterSheet startId={modal.id} onClose={closeModal} />}
        <div className="toasts" role="status" aria-live="polite">
          {toastText && <div className="toast" key={toastText}><Icon name="check" size={18} />{toastText}</div>}
          {update && !toastText && <button type="button" className="toast" onClick={() => window.location.reload()}>New version available · <b>Reload</b></button>}
        </div>
      </div>
    </AppContext.Provider>
  );
}
