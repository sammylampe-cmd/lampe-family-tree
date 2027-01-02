"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapIcon, MeIcon, MoonIcon, MoreIcon, SearchIcon, StoriesIcon, SunIcon, TreeIcon } from "./Icons";
import { PersonSheet } from "./PersonSheet";
import { TreeCanvas } from "./TreeCanvas";
import { withBase } from "@/lib/base-path";
import { tapFeedback } from "@/lib/haptics";
import { planReveal, type SideId } from "@/lib/layout";
import type { FamilyData, FilterId, Person } from "@/lib/types";

const skeleton = (
  <div className="panel skeleton-panel" aria-hidden="true">
    <div className="skeleton" />
    <div className="skeleton" />
    <div className="skeleton" />
  </div>
);
const MapView = dynamic(() => import("./MapView").then((mod) => mod.MapView), {
  ssr: false,
  loading: () => skeleton,
});
const TimelineView = dynamic(() => import("./TimelineView").then((mod) => mod.TimelineView), {
  ssr: false,
  loading: () => skeleton,
});
const SearchView = dynamic(() => import("./SearchView").then((mod) => mod.SearchView), {
  ssr: false,
  loading: () => <div className="panel skeleton-panel" aria-hidden="true"><div className="skeleton" /><div className="skeleton" /><div className="skeleton" /></div>,
});
const RelatedView = dynamic(() => import("./RelatedView").then((mod) => mod.RelatedView), {
  ssr: false,
  loading: () => <div className="panel skeleton-panel" aria-hidden="true"><div className="skeleton" /><div className="skeleton" /></div>,
});
const PosterSheet = dynamic(() => import("./PosterSheet").then((mod) => mod.PosterSheet), { ssr: false });
const StoriesView = dynamic(() => import("./StoriesView").then((mod) => mod.StoriesView), {
  ssr: false,
  loading: () => skeleton,
});

type Tab = "tree" | "search" | "stories" | "map";

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "direct", label: "Direct line" },
  { id: "all", label: "Everyone" },
  { id: "sammy", label: "Sammy's side" },
  { id: "frasier", label: "Frasier's side" },
];

const TABS: { id: Tab; label: string; icon: typeof TreeIcon }[] = [
  { id: "tree", label: "Tree", icon: TreeIcon },
  { id: "search", label: "Search", icon: SearchIcon },
  { id: "stories", label: "Stories", icon: StoriesIcon },
  { id: "map", label: "Map", icon: MapIcon },
];

export function FamilyApp({ initialData }: { initialData: FamilyData }) {
  const [data, setData] = useState<FamilyData>(initialData);
  const [tab, setTab] = useState<Tab>("tree");
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [filter, setFilter] = useState<FilterId>("direct");
  const [openBranches, setOpenBranches] = useState<Set<string>>(new Set());
  const [openFamilies, setOpenFamilies] = useState<Set<string>>(new Set());
  const [expandAll, setExpandAll] = useState(false);
  const [expandedSide, setExpandedSide] = useState<SideId | null>(null);
  const compactView = useRef<{ branches: Set<string>; families: Set<string> } | null>(null);
  const [selected, setSelected] = useState<Person | null>(null);
  const [origin, setOrigin] = useState<DOMRect | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [familyFocusId, setFamilyFocusId] = useState<string | null>(null);
  const [focusTrail, setFocusTrail] = useState<string[]>([]);
  const [includeRing, setIncludeRing] = useState(true);
  const treeBeforeFocus = useRef<{
    expandAll: boolean;
    expandedSide: SideId | null;
    branches: Set<string>;
    families: Set<string>;
  } | null>(null);
  const [calloutOpen, setCalloutOpen] = useState(false);
  const [relatedOpen, setRelatedOpen] = useState(false);
  const [relatedPerson, setRelatedPerson] = useState<Person | null>(null);
  const [posterOpen, setPosterOpen] = useState(false);
  const [dark, setDark] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [updateReady, setUpdateReady] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const pullStart = useRef<number | null>(null);
  const viewKey = relatedOpen ? "related" : timelineOpen ? "timeline" : tab;
  const [shownKey, setShownKey] = useState(viewKey);
  const [leavingKey, setLeavingKey] = useState<string | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const stored = localStorage.getItem("theme");
    const apply = (next: boolean) => {
      setDark(next);
      document.documentElement.classList.toggle("dark", next);
    };
    apply(stored ? stored === "dark" : media.matches);
    const onChange = () => {
      if (!localStorage.getItem("theme")) apply(media.matches);
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const hadController = Boolean(navigator.serviceWorker.controller);
    const onControllerChange = () => {
      if (hadController) setUpdateReady(true);
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    void navigator.serviceWorker.register(withBase("/sw.js"), { scope: withBase("/") }).then((registration) => {
      const markWaiting = () => {
        if (registration.waiting && navigator.serviceWorker.controller) setUpdateReady(true);
      };
      markWaiting();
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        worker?.addEventListener("statechange", () => {
          if (worker.state === "installed" || worker.state === "activated") markWaiting();
          if (worker.state === "activated" && hadController) setUpdateReady(true);
        });
      });
      void registration.update();
    });

    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void navigator.serviceWorker.getRegistration().then((registration) => registration?.update());
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const people = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data]);

  useEffect(() => {
    if (viewKey === shownKey) return;
    setLeavingKey(shownKey);
    setShownKey(viewKey);
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = window.setTimeout(() => setLeavingKey(null), reduced ? 0 : 200);
    return () => window.clearTimeout(id);
  }, [viewKey, shownKey]);

  async function loadFamily() {
    const response = await fetch(withBase("/family.json"));
    if (!response.ok) return;
    const payload = (await response.json()) as FamilyData;
    setData(payload);
  }

  async function refresh() {
    setRefreshing(true);
    await loadFamily();
    setRefreshing(false);
  }

  function showEveryone() {
    if (!expandAll && !expandedSide) {
      compactView.current = { branches: new Set(openBranches), families: new Set(openFamilies) };
    }
    setExpandedSide(null);
    setExpandAll(true);
  }

  function expandSide(side: SideId) {
    if (expandedSide === side) return;
    if (!expandAll && !expandedSide) {
      compactView.current = { branches: new Set(openBranches), families: new Set(openFamilies) };
    }
    setFamilyFocusId(null);
    setFocusTrail([]);
    treeBeforeFocus.current = null;
    setFilter(side);
    setExpandedSide(side);
    setExpandAll(false);
    setOpenBranches(new Set());
    setOpenFamilies(new Set());
    tapFeedback();
  }

  function expandSelectedSide() {
    setFamilyFocusId(null);
    setFocusTrail([]);
    treeBeforeFocus.current = null;
    setExpandAll(true);
    setOpenBranches(new Set());
    setOpenFamilies(new Set());
    tapFeedback();
  }

  function collapseSelectedSide() {
    setExpandAll(false);
    setOpenBranches(new Set());
    setOpenFamilies(new Set());
    setFocusId(null);
    tapFeedback();
  }

  function collapseTree() {
    const saved = compactView.current;
    setExpandAll(false);
    setExpandedSide(null);
    if (filter === "sammy" || filter === "frasier") setFilter("direct");
    setOpenBranches(saved ? new Set(saved.branches) : new Set());
    setOpenFamilies(saved ? new Set(saved.families) : new Set());
    setFocusId(null);
    compactView.current = null;
    tapFeedback();
  }

  function enterFamilyFocus(person: Person) {
    if (!familyFocusId) {
      treeBeforeFocus.current = {
        expandAll,
        expandedSide,
        branches: new Set(openBranches),
        families: new Set(openFamilies),
      };
    }
    setTab("tree");
    setTimelineOpen(false);
    setRelatedOpen(false);
    setSelected(null);
    setFamilyFocusId(person.id);
    setFocusId(person.id);
    setFocusTrail((trail) => [...trail.filter((id) => id !== person.id), person.id].slice(-8));
    setCalloutOpen(false);
    tapFeedback();
  }

  function leaveFamilyFocus() {
    const saved = treeBeforeFocus.current;
    setFamilyFocusId(null);
    setFocusTrail([]);
    if (saved) {
      setExpandAll(saved.expandAll);
      setExpandedSide(saved.expandedSide);
      setOpenBranches(new Set(saved.branches));
      setOpenFamilies(new Set(saved.families));
    }
    treeBeforeFocus.current = null;
    tapFeedback();
  }

  function focusBack() {
    if (focusTrail.length < 2) return;
    const previous = focusTrail[focusTrail.length - 2];
    const person = people.get(previous);
    setFocusTrail((trail) => trail.slice(0, -1));
    if (person) {
      setFamilyFocusId(person.id);
      setFocusId(person.id);
    }
    tapFeedback();
  }

  function openPerson(person: Person, rect?: DOMRect | null) {
    if (!rect) {
      setTab("tree");
      setTimelineOpen(false);
      setRelatedOpen(false);
      setFamilyFocusId(null);
      setFocusTrail([]);
      treeBeforeFocus.current = null;
      showEveryone();
    } else if (!familyFocusId && !expandAll) {
      const plan = planReveal(data, person.id, filter, expandedSide);
      if (plan.branches.size || plan.families.size) {
        setOpenBranches((current) => new Set([...current, ...plan.branches]));
        setOpenFamilies((current) => new Set([...current, ...plan.families]));
      }
    }
    setOrigin(rect ?? null);
    setSelected(person);
    setFocusId(person.id);
    setCalloutOpen(false);
    tapFeedback();
  }

  function changeFilter(next: FilterId) {
    if (next === "sammy" || next === "frasier") {
      expandSide(next);
      return;
    }
    setFamilyFocusId(null);
    setFocusTrail([]);
    treeBeforeFocus.current = null;
    setFilter(next);
    setExpandedSide(null);
    setExpandAll(next === "all");
    setOpenBranches(new Set());
    setOpenFamilies(new Set());
    compactView.current = null;
    tapFeedback();
  }

  function toggleBranch(branch: string) {
    setOpenBranches((current) => {
      const next = new Set(current);
      if (next.has(branch)) next.delete(branch);
      else next.add(branch);
      return next;
    });
    tapFeedback();
  }

  function toggleFamily(personId: string) {
    setOpenFamilies((current) => {
      const next = new Set(current);
      if (next.has(personId)) next.delete(personId);
      else next.add(personId);
      return next;
    });
    setFocusId(personId);
    tapFeedback();
  }

  function toggleTheme() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    localStorage.setItem("theme", next ? "dark" : "light");
    tapFeedback();
  }

  function jumpToSammy() {
    const sammy = people.get("I3");
    if (!sammy) return;
    setTab("tree");
    setTimelineOpen(false);
    setRelatedOpen(false);
    setFilter("direct");
    openPerson(sammy);
  }

  function selectTab(next: Tab) {
    setTab(next);
    setTimelineOpen(false);
    setRelatedOpen(false);
    setCollapsed(false);
    tapFeedback();
  }

  const focusedPerson = familyFocusId ? people.get(familyFocusId) ?? null : null;
  const viewLabel = relatedOpen
    ? "Related"
    : timelineOpen
      ? "Timeline"
      : tab === "tree"
        ? expandedSide
          ? `${expandedSide === "sammy" ? "Sammy's side" : "Frasier's side"} · ${expandAll ? "Expanded" : "Collapsed"}`
          : expandAll || filter === "all"
            ? "Everyone"
            : "Direct line"
        : tab === "map"
          ? "Map"
          : tab === "stories"
            ? "Stories"
            : "Search";
  const title = "Lampe & Lipton Family Tree";

  return (
    <div
      className="app-shell"
      onPointerDown={(event) => {
        const panel = (event.target as HTMLElement).closest(".panel");
        if (panel && panel.scrollTop <= 0) pullStart.current = event.clientY;
      }}
      onPointerUp={(event) => {
        if (pullStart.current == null) return;
        const dy = event.clientY - pullStart.current;
        pullStart.current = null;
        if (dy > 72) void refresh();
      }}
    >
      <header className={`topbar ${collapsed ? "collapsed" : ""}`}>
        <div className="nav-row">
          <p className="nav-title">{focusedPerson ? focusedPerson.shortName : title}</p>
          <div className="nav-actions">
            <button className="icon-btn" type="button" onClick={jumpToSammy} aria-label="Jump to Sammy">
              <MeIcon />
            </button>
            <button className="icon-btn" type="button" onClick={toggleTheme} aria-label="Toggle appearance">
              {dark ? <SunIcon /> : <MoonIcon />}
            </button>
            <button
              className="icon-btn"
              type="button"
              aria-label="More"
              aria-expanded={moreOpen}
              onClick={() => {
                setMoreOpen((open) => !open);
                tapFeedback();
              }}
            >
              <MoreIcon />
            </button>
          </div>
        </div>
        <h1 className="large-title">{title}</h1>
        <p className="view-subtitle">{viewLabel}</p>
        {tab === "tree" && !timelineOpen && !relatedOpen && !familyFocusId && (
          <div className="segmented filters" role="tablist" aria-label="Tree filters">
            {FILTERS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={filter === item.id ? "active" : ""}
                onClick={() => changeFilter(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
        {(timelineOpen || relatedOpen) && (
          <button
            className="text-btn timeline-link"
            type="button"
            onClick={() => {
              setTimelineOpen(false);
              setRelatedOpen(false);
              tapFeedback();
            }}
          >
            Back
          </button>
        )}
        {refreshing && <p className="hint refresh-hint">Updating…</p>}
      </header>

      {updateReady && (
        <div className="update-banner" role="status">
          <span>Update available</span>
          <button className="text-btn" type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      )}

      <main className="stage stage-fade">
        <div
          className={`tree-pane ${viewKey === "tree" || leavingKey === "tree" ? "" : "away"} ${leavingKey === "tree" && viewKey !== "tree" ? "leaving" : ""}`}
          aria-hidden={viewKey !== "tree"}
        >
          <TreeCanvas
            data={data}
            filter={filter}
            openBranches={openBranches}
            openFamilies={openFamilies}
            expandAll={expandAll}
            expandedSide={expandedSide}
            onToggleBranch={toggleBranch}
            onToggleFamily={toggleFamily}
            onExpandAll={() => {
              if (expandedSide) {
                expandSelectedSide();
                return;
              }
              setFamilyFocusId(null);
              setFocusTrail([]);
              treeBeforeFocus.current = null;
              showEveryone();
              tapFeedback();
            }}
            onExpandSide={expandSide}
            onCollapse={() => {
              if (expandedSide) collapseSelectedSide();
              else collapseTree();
            }}
            onOpen={openPerson}
            onFocus={enterFamilyFocus}
            onShowEveryone={leaveFamilyFocus}
            onFocusBack={focusBack}
            onFocusCrumb={(personId) => {
              const person = people.get(personId);
              if (person) enterFamilyFocus(person);
            }}
            onToggleRing={() => {
              setIncludeRing((current) => !current);
              tapFeedback();
            }}
            onPan={() => setCollapsed(true)}
            focusId={focusId}
            familyFocusId={familyFocusId}
            focusTrail={focusTrail}
            includeRing={includeRing}
          />
        </div>
        {(viewKey === "related" || leavingKey === "related") && (
          <div className={`view-layer ${leavingKey === "related" && viewKey !== "related" ? "leaving" : ""}`}>
            <RelatedView
              data={data}
              initialB={relatedPerson}
              onOpen={openPerson}
              onScroll={(top) => setCollapsed(top > 12)}
            />
          </div>
        )}
        {(viewKey === "timeline" || leavingKey === "timeline") && (
          <div className={`view-layer ${leavingKey === "timeline" && viewKey !== "timeline" ? "leaving" : ""}`}>
            <TimelineView data={data} onOpen={openPerson} onScroll={(top) => setCollapsed(top > 12)} />
          </div>
        )}
        {(viewKey === "map" || leavingKey === "map") && (
          <div className={`view-layer ${leavingKey === "map" && viewKey !== "map" ? "leaving" : ""}`}>
            <MapView data={data} onOpen={openPerson} photoBase="/lampe-family-tree" />
          </div>
        )}
        {(viewKey === "stories" || leavingKey === "stories") && (
          <div className={`view-layer ${leavingKey === "stories" && viewKey !== "stories" ? "leaving" : ""}`}>
            <StoriesView
              data={data}
              onOpen={openPerson}
              onOpenMarriages={() => setCalloutOpen(true)}
              onScroll={(top) => setCollapsed(top > 12)}
              photoBase="/lampe-family-tree"
            />
          </div>
        )}
        {(viewKey === "search" || leavingKey === "search") && (
          <div className={`view-layer ${leavingKey === "search" && viewKey !== "search" ? "leaving" : ""}`}>
            <SearchView
              data={data}
              onOpen={openPerson}
              onOpenBranch={(branch) => {
                setTab("tree");
                setTimelineOpen(false);
                setRelatedOpen(false);
                setFamilyFocusId(null);
                setFocusTrail([]);
                if (expandAll) {
                  setExpandAll(false);
                  setExpandedSide(null);
                  setFilter("direct");
                }
                setOpenBranches((current) => new Set([...current, branch]));
                setCollapsed(false);
              }}
              onScroll={(top) => setCollapsed(top > 12)}
            />
          </div>
        )}
      </main>

      <nav className="tabbar" aria-label="Views">
        {TABS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`tab ${tab === item.id && !timelineOpen && !relatedOpen ? "active" : ""}`}
              onClick={() => selectTab(item.id)}
            >
              <Icon />
              {item.label}
            </button>
          );
        })}
      </nav>

      {selected && (
        <PersonSheet
          person={people.get(selected.id) ?? selected}
          data={data}
          origin={origin}
          onClose={() => setSelected(null)}
          onJump={(person) => openPerson(person)}
          onFocus={(person) => enterFamilyFocus(person)}
          onRelated={(person) => {
            setSelected(null);
            setRelatedPerson(person);
            setRelatedOpen(true);
            setTimelineOpen(false);
          }}
        />
      )}

      {moreOpen && (
        <>
          <button className="sheet-backdrop" aria-label="Close menu" onClick={() => setMoreOpen(false)} type="button" />
          <section className="sheet detent-medium more-sheet" role="dialog" aria-modal="true" aria-label="More">
            <div className="grabber" />
            <h2>More</h2>
            <div className="tree-legend" aria-label="Tree legend">
              <div><span className="legend-swatch married" aria-hidden="true" />Married</div>
              <div><span className="legend-swatch divorced" aria-hidden="true" />Divorced</div>
              <div><span className="legend-swatch step" aria-hidden="true" />Step</div>
              <div><span className="legend-swatch descent" aria-hidden="true" />Parent to child</div>
            </div>
            <div className="inset-group">
              <button
                className="inset-row more-row"
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setTimelineOpen(true);
                  setRelatedOpen(false);
                  setFamilyFocusId(null);
                  setCollapsed(false);
                  tapFeedback();
                }}
              >
                Timeline
              </button>
              <button
                className="inset-row more-row"
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setPosterOpen(true);
                  tapFeedback();
                }}
              >
                Export poster
              </button>
              <button
                className="inset-row more-row"
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setRelatedPerson(null);
                  setRelatedOpen(true);
                  setTimelineOpen(false);
                  setCollapsed(false);
                  tapFeedback();
                }}
              >
                How are we related
              </button>
              <button
                className="inset-row more-row"
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  selectTab("stories");
                }}
              >
                Stories
              </button>
              <button
                className="inset-row more-row"
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  selectTab("map");
                }}
              >
                Immigration journeys
              </button>
            </div>
          </section>
        </>
      )}

      {posterOpen && <PosterSheet data={data} onClose={() => setPosterOpen(false)} />}

      {calloutOpen && (
        <>
          <button className="sheet-backdrop" aria-label="Close" onClick={() => setCalloutOpen(false)} type="button" />
          <section className="sheet detent-medium" role="dialog" aria-modal="true">
            <div className="grabber" />
            <h2>{data.callout.title}</h2>
            <p className="story">{data.callout.summary}</p>
            <div className="inset-group" style={{ marginTop: 16 }}>
              {data.callout.marriages.map((marriage) => {
                const husband = people.get(marriage.husband);
                const wife = people.get(marriage.wife);
                return (
                  <div key={marriage.familyId} className="inset-row source-row">
                    <strong>
                      {husband?.displayName} & {wife?.displayName}
                    </strong>
                    <small>{marriage.note}</small>
                    {husband && (
                      <button className="text-btn" type="button" onClick={() => openPerson(husband)}>
                        {husband.displayName}
                      </button>
                    )}
                    {wife && (
                      <button className="text-btn" type="button" onClick={() => openPerson(wife)}>
                        {wife.displayName}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
