import { useEffect, useRef, useState } from "react";

export type NavView = "tree" | "search" | "stories" | "map" | "timeline" | "related";
export type NavTree = "" | "all" | "sammy" | "frasier" | "sammy-all" | "frasier-all";

export type NavRoute = {
  view: NavView;
  tree: NavTree;
  focus: string | null;
  person: string | null;
  a: string | null;
  b: string | null;
};

export type NavExtra = { tab: string; trail: string[]; branches: string[]; families: string[]; tree: NavTree };

export const HOME: NavRoute = { view: "tree", tree: "", focus: null, person: null, a: null, b: null };

const VIEWS = ["tree", "search", "stories", "map", "timeline", "related"];
const TREES = ["all", "sammy", "frasier", "sammy-all", "frasier-all"];

export function routeHash(route: Partial<NavRoute>) {
  const params = new URLSearchParams();
  const view = route.view ?? "tree";
  if (view !== "tree") params.set("view", view);
  if (view === "tree" && route.tree && !route.focus) params.set("tree", route.tree);
  if (view === "tree" && route.focus) params.set("focus", route.focus);
  if (view === "related" && route.a) params.set("a", route.a);
  if (view === "related" && route.b) params.set("b", route.b);
  if (route.person) params.set("person", route.person);
  const text = params.toString();
  return text ? `#${text}` : "";
}

export function parseHash(hash: string, known: (id: string) => boolean): NavRoute {
  const params = new URLSearchParams(hash.replace(/^#/, ""));
  const id = (key: string) => {
    const value = params.get(key);
    return value && known(value) ? value : null;
  };
  const view = params.get("view") ?? "tree";
  const tree = params.get("tree") ?? "";
  return {
    view: (VIEWS.includes(view) ? view : "tree") as NavView,
    tree: (TREES.includes(tree) ? tree : "") as NavTree,
    focus: id("focus"),
    person: id("person"),
    a: id("a"),
    b: id("b"),
  };
}

export function shareUrl(route: Partial<NavRoute>) {
  return `${window.location.origin}${window.location.pathname}${routeHash(route)}`;
}

type Entry = { index: number; hash: string; extra?: NavExtra; overlay?: number };

function urlFor(hash: string) {
  return `${window.location.pathname}${window.location.search}${hash}`;
}

function current(): Entry | null {
  const entry = (window.history.state as { familyNav?: Entry } | null)?.familyNav;
  return entry && typeof entry.index === "number" ? entry : null;
}

function write(kind: "push" | "replace", entry: Entry) {
  const state = { familyNav: entry };
  if (kind === "push") window.history.pushState(state, "", urlFor(entry.hash));
  else window.history.replaceState(state, "", urlFor(entry.hash));
}

// Sheets and other temporary layers take a history entry each, so Back dismisses the top one.
type Layer = { close: () => void; keep: boolean };
const layers: Layer[] = [];
let depth = 0;
let unwinding = false;
let base: Entry | null = null;
let resync = () => {};
let queued = false;
// Layers waiting underneath an open profile.
const parked: Layer[] = [];

const sameView = (a: NavRoute, b: NavRoute) => routeHash({ ...a, person: null }) === routeHash({ ...b, person: null });

function dropLayers(keep: boolean) {
  for (const layer of [...parked.splice(0), ...layers.splice(0)].reverse()) {
    if (keep && layer.keep) parked.unshift(layer);
    else layer.close();
  }
}

function unpark() {
  if (!parked.length) return;
  layers.unshift(...parked.splice(0));
  schedule();
}

function reconcile() {
  queued = false;
  if (unwinding || !base) return;
  if (depth > layers.length) {
    unwinding = true;
    window.history.go(layers.length - depth);
    return;
  }
  while (depth < layers.length) {
    depth += 1;
    write("push", { ...base, overlay: depth });
  }
  resync();
}

function schedule() {
  if (queued) return;
  queued = true;
  queueMicrotask(reconcile);
}

// `keep` leaves the layer open underneath a profile opened from it.
export function useBackClose(close: () => void, active = true, keep = false) {
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    if (!active) return;
    const layer = { close: () => latest.current(), keep };
    layers.push(layer);
    schedule();
    return () => {
      const at = layers.indexOf(layer);
      if (at >= 0) layers.splice(at, 1);
      const held = parked.indexOf(layer);
      if (held >= 0) parked.splice(held, 1);
      schedule();
    };
  }, [active, keep]);
}

// Mirrors app state into browser history so Back, Forward, and shared links work.
export function useHistorySync(
  route: NavRoute,
  extra: NavExtra,
  known: (id: string) => boolean,
  apply: (route: NavRoute, extra: NavExtra | null) => void,
) {
  const latest = useRef({ route, extra, known, apply });
  latest.current = { route, extra, known, apply };
  const stack = useRef<string[]>([]);
  const index = useRef(0);
  const pending = useRef(false);
  const restoring = useRef(false);
  const overwrite = useRef(false);
  const started = useRef(false);
  const [tick, setTick] = useState(0);
  const hash = routeHash(route);
  const extraKey = JSON.stringify(extra);

  const sync = useRef(() => {});
  sync.current = () => {
    if (!started.current || pending.current) return;
    const { route: now, extra: nowExtra } = latest.current;
    const next = routeHash(now);
    const at = index.current;
    const prevHash = stack.current[at] ?? "";
    const keep = sameView(parseHash(prevHash, () => true), now);
    if (parked.length && !keep) dropLayers(false);
    if (depth > 0 || unwinding || queued) {
      // Route changes wait until temporary layers have left the history.
      if (next !== prevHash) {
        dropLayers(keep && Boolean(now.person));
      } else base = { index: at, hash: next, extra: nowExtra };
      if (next !== prevHash || depth !== layers.length) schedule();
      return;
    }
    const commit = (kind: "push" | "replace") => {
      base = { index: index.current, hash: next, extra: nowExtra };
      write(kind, base);
      if (!now.person) unpark();
    };
    if (next === prevHash) {
      restoring.current = false;
      overwrite.current = false;
      commit("replace");
      return;
    }
    if (restoring.current || overwrite.current) {
      restoring.current = false;
      overwrite.current = false;
      stack.current[at] = next;
      commit("replace");
      return;
    }
    const prev = parseHash(prevHash, () => true);
    const goBack = (to: number) => {
      pending.current = true;
      window.history.go(to - at);
    };
    if (now.view === "related" && prev.view === "related" && !now.person && !prev.person) {
      stack.current[at] = next;
      commit("replace");
      return;
    }
    if (prev.person && !now.person) {
      // Closing a profile drops the profiles walked through to reach it.
      let to = at;
      while (to > 0 && parseHash(stack.current[to] ?? "", () => true).person) to -= 1;
      if (to < at && stack.current[to] === next) return goBack(to);
      if (prev.view === now.view) {
        if (to < at && parseHash(stack.current[to] ?? "", () => true).view === now.view) {
          overwrite.current = true;
          return goBack(to);
        }
        stack.current[at] = next;
        commit("replace");
        return;
      }
    }
    if (at > 0 && stack.current[at - 1] === next) return goBack(at - 1);
    if (prev.view === "related" && now.view !== "related" && !now.person) {
      let to = at - 1;
      while (to > 0 && parseHash(stack.current[to] ?? "", () => true).person) to -= 1;
      if (to >= 0 && stack.current[to] === next) return goBack(to);
    }
    if (prev.focus && !now.focus && now.view === "tree" && !now.person) {
      let to = at;
      while (to > 0 && parseHash(stack.current[to] ?? "", () => true).focus) to -= 1;
      if (to < at && stack.current[to] === next) return goBack(to);
    }
    index.current = at + 1;
    stack.current = [...stack.current.slice(0, at + 1), next];
    commit("push");
  };

  useEffect(() => {
    resync = () => sync.current();
    const restore = (entry: Entry | null) => {
      const target = parseHash(window.location.hash, latest.current.known);
      restoring.current = true;
      latest.current.apply(target, entry?.extra ?? null);
      setTick((value) => value + 1);
    };

    if (!started.current) {
      started.current = true;
      const saved = current();
      const target = routeHash(parseHash(window.location.hash, latest.current.known));
      if (saved) {
        index.current = saved.index;
        stack.current[saved.index] = target;
        base = { ...saved, overlay: undefined };
        if (saved.overlay) {
          // Reloaded with a sheet open: step back off its entries.
          depth = saved.overlay;
          schedule();
        }
        if (target) restore(saved);
      } else {
        base = { index: 0, hash: "" };
        write("replace", base);
        stack.current = [""];
        if (target) {
          index.current = 1;
          stack.current.push(target);
          base = { index: 1, hash: target };
          write("push", base);
          restore(null);
        }
      }
    }

    const onPop = () => {
      const entry = current();
      const level = entry?.overlay ?? 0;
      if (unwinding) {
        unwinding = false;
        depth = level;
        reconcile();
        return;
      }
      if (depth > 0 && entry && entry.index === index.current) {
        depth = level;
        for (const layer of layers.splice(level).reverse()) layer.close();
        return;
      }
      if (level > 0) {
        // Forward into a sheet that no longer exists.
        depth = level;
        schedule();
        return;
      }
      depth = 0;
      dropLayers(sameView(latest.current.route, parseHash(window.location.hash, () => true)));
      if (entry) {
        index.current = entry.index;
        stack.current[entry.index] = entry.hash;
        base = entry;
      } else {
        index.current += 1;
        stack.current = [...stack.current.slice(0, index.current), routeHash(parseHash(window.location.hash, latest.current.known))];
        base = { index: index.current, hash: stack.current[index.current] };
        write("replace", base);
      }
      if (pending.current) {
        pending.current = false;
        sync.current();
        return;
      }
      restore(entry);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    if (restoring.current && tick === 0) return;
    sync.current();
  }, [hash, extraKey, tick]);
}
