import { casualName, possessive, relate, type KinshipResult } from "./kinship";
import type { FamilyData, Person } from "./types";

export type Connection = Omit<KinshipResult, "kind"> & { kind: KinshipResult["kind"] | "distant"; owner?: string; brief?: string };

type Graph = {
  people: Map<string, Person>;
  edges: Map<string, string[]>;
  extra: Map<string, string>;
  divorced: Set<string>;
  cache: Map<string, Connection>;
};

const graphs = new WeakMap<FamilyData, Graph>();

const REVERSE: Record<string, string> = {
  grandchild: "grandparent",
  grandson: "grandparent",
  grandparent: "grandchild",
  "great-grandchild": "great-grandparent",
  "step-grandchild": "step-grandparent",
  "daughter-in-law": "parent-in-law",
  "possible mother": "possible child",
  "probable parent": "probable child",
};

function gendered(word: string, sex: string | null) {
  if (sex !== "M" && sex !== "F") return word;
  const male = sex === "M";
  return word
    .replace(/grandparent$/, male ? "grandfather" : "grandmother")
    .replace(/grandchild$/, male ? "grandson" : "granddaughter")
    .replace(/^parent-in-law$/, male ? "father-in-law" : "mother-in-law")
    .replace(/^sibling$/, male ? "brother" : "sister");
}

function graphOf(data: FamilyData): Graph {
  const known = graphs.get(data);
  if (known) return known;
  const people = new Map(data.people.map((person) => [person.id, person]));
  const sets = new Map<string, Set<string>>();
  const link = (a: string, b: string) => {
    if (a === b || !people.has(a) || !people.has(b)) return;
    if (!sets.has(a)) sets.set(a, new Set());
    if (!sets.has(b)) sets.set(b, new Set());
    sets.get(a)!.add(b);
    sets.get(b)!.add(a);
  };
  for (const person of data.people) {
    for (const id of [...person.parentIds, ...person.childIds, ...person.spouseIds, ...person.siblingIds]) link(person.id, id);
  }
  const extra = new Map<string, string>();
  for (const rel of data.extraRelations) {
    link(rel.from, rel.to);
    const type = rel.type === "family" ? "relative" : rel.type;
    extra.set(`${rel.from}>${rel.to}`, type);
    extra.set(`${rel.to}>${rel.from}`, REVERSE[type] ?? type);
  }
  const divorced = new Set<string>();
  for (const family of data.families) {
    if (family.divorced && family.husband && family.wife) {
      divorced.add(`${family.husband}>${family.wife}`);
      divorced.add(`${family.wife}>${family.husband}`);
    }
  }
  const edges = new Map([...sets].map(([id, set]) => [id, [...set]]));
  const graph = { people, edges, extra, divorced, cache: new Map<string, Connection>() };
  graphs.set(data, graph);
  return graph;
}

function phrase(label: string, owner: string) {
  const at = label.indexOf(` of ${owner} `);
  if (at < 0) return `${owner} ${label}`;
  return `the ${label.slice(0, at)} of ${owner} ${label.slice(at + owner.length + 5)}`;
}

function direct(data: FamilyData, graph: Graph, from: Person, to: Person): Connection | null {
  const key = `${from.id}>${to.id}`;
  const owner = possessive(casualName(from));
  const make = (label: string, kind: Connection["kind"], path?: Connection["path"]): Connection => ({
    label,
    kind,
    sentence: `${casualName(to)} is ${phrase(label, owner)}.`,
    path: path ?? [from, to].map((person) => ({ id: person.id, name: person.displayName })),
  });
  const result = relate(data, from.id, to.id);
  if (result.kind === "self") return result;
  if (result.kind !== "none") {
    if (result.path.length === 2 && graph.divorced.has(key)) return make(`ex-${result.label}`, "marriage");
    if (result.path.length === 2 && from.spouseLinks.some((l) => l.id === to.id && l.type === "biological co-parent")) return make("co-parent", "marriage");
    const up = from.parentLinks.find((link) => link.id === to.id);
    if (up?.type === "step-parent") return make(`step${result.label}`, "marriage");
    const down = to.parentLinks.find((link) => link.id === from.id);
    if (down?.type === "step-parent") return make(`step${result.label}`, "marriage");
    // Relations through a former spouse read better spelled out step by step.
    if (result.kind === "marriage" && result.path.length > 2) {
      const ids = result.path.map((step) => step.id);
      const split = (a: string, b: string) => graph.divorced.has(`${a}>${b}`) || graph.people.get(a)!.spouseLinks.some((l) => l.id === b && l.type === "biological co-parent");
      if (ids.some((id, i) => i > 0 && split(ids[i - 1], id))) return null;
    }
    return result;
  }
  if (from.siblingIds.includes(to.id)) return make(gendered("sibling", to.sex), "blood");
  const extra = graph.extra.get(key);
  return extra ? make(gendered(extra, to.sex), "blood") : null;
}

function shortestPath(graph: Graph, from: string, to: string) {
  const prev = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i += 1) {
    const id = queue[i];
    if (id === to) {
      const path: Person[] = [];
      for (let at: string | null = id; at; at = prev.get(at) ?? null) path.unshift(graph.people.get(at)!);
      return path;
    }
    for (const next of graph.edges.get(id) ?? []) {
      if (prev.has(next)) continue;
      prev.set(next, id);
      queue.push(next);
    }
  }
  return null;
}

function short(label: string) {
  return label.replace(/, through .*$/, "");
}

// Inside one sentence, first names are enough unless two people on the path share one.
function namer(path: Person[]) {
  return (person: Person) =>
    person.nameUnknown || path.some((other) => other.id !== person.id && other.shortName === person.shortName) ? casualName(person) : person.shortName;
}

function build(data: FamilyData, graph: Graph, fromId: string, toId: string): Connection {
  const from = graph.people.get(fromId);
  const to = graph.people.get(toId);
  if (!from || !to) return relate(data, fromId, toId);
  const near = direct(data, graph, from, to);
  if (near) {
    if (near.kind === "self") return near;
    const say = namer(near.path.map((step) => graph.people.get(step.id)!));
    const owner = possessive(casualName(from));
    let sentence = near.sentence.split(`${casualName(to)} is `).join(`${say(to)} is `).split(owner).join(possessive(say(from)));
    const via = near.label.match(/, through (.*)$/)?.[1];
    const spouse = via && near.path.map((step) => graph.people.get(step.id)!).find((p) => casualName(p) === via);
    if (spouse) sentence = sentence.split(`through ${via}`).join(`through ${say(spouse)}`);
    return { ...near, sentence, owner: possessive(say(from)) };
  }
  const path = shortestPath(graph, fromId, toId);
  if (!path) return relate(data, fromId, toId);
  const steps = path.map((person) => ({ id: person.id, name: person.displayName }));

  // Describe the path in as few named hops as possible.
  const hops: { person: Person; label: string }[] = [];
  let at = 0;
  while (at < path.length - 1) {
    let next = path.length - 1;
    let hop: Connection | null = null;
    for (; next > at; next -= 1) {
      hop = direct(data, graph, path[at], path[next]);
      if (hop) break;
    }
    if (!hop) next = at + 1;
    hops.push({ person: path[next], label: hop ? short(hop.label) : "relative" });
    at = next;
  }

  const say = namer(path);
  const owner = possessive(casualName(from));
  if (hops.length === 2) {
    const [a, b] = hops;
    const first = phrase(a.label, owner);
    const second = phrase(b.label, possessive(say(a.person)));
    const nested = a.label.includes(" of ") || b.label.includes(" of ");
    return {
      brief: b.label.includes(" of ") ? undefined : `${possessive(say(a.person))} ${b.label}`,
      label: nested ? `related through ${a.person.shortName}` : `${b.label} of ${phrase(a.label, possessive(casualName(from)))}`,
      owner,
      kind: "distant",
      path: steps,
      sentence: `${say(a.person)} is ${first}, and ${say(to)} is ${second}.`,
    };
  }
  const via = hops[0];
  return {
    label: `related through ${casualName(via.person)}`,
    kind: "distant",
    path: steps,
    owner,
    sentence: `${say(to)} is connected to ${say(from)} through ${phrase(via.label, owner)}, ${say(via.person)}.`,
  };
}

export function connect(data: FamilyData, fromId: string, toId: string): Connection {
  const graph = graphOf(data);
  const key = `${fromId}>${toId}`;
  let result = graph.cache.get(key);
  if (!result) {
    result = build(data, graph, fromId, toId);
    graph.cache.set(key, result);
  }
  return result;
}

function personal(text: string, me: Person, owner?: string) {
  const name = casualName(me);
  const swap = (value: string, who: string) => value.replace(new RegExp(`(^| is | of | through )${who.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} `), "$1your ");
  const full = swap(text, possessive(name));
  return (full === text && owner ? swap(text, owner) : full)
    .replace(/ is connected to .*? through /, " is connected to you through ")
    .split(`between ${name} and`).join("between you and");
}

export function connectToMe(data: FamilyData, me: Person, toId: string): Connection {
  const result = connect(data, me.id, toId);
  if (result.kind === "self") return { ...result, label: "you", sentence: "This is you." };
  return { ...result, label: personal(result.label, me), sentence: personal(result.sentence, me, result.owner) };
}

export function myLabel(data: FamilyData, me: Person, toId: string) {
  const result = connectToMe(data, me, toId);
  if (result.kind === "self") return "You";
  if (result.kind === "none") return "";
  if (result.label.startsWith("related through")) return `R${result.label.slice(1)}`;
  if (result.label.includes(" your ")) return `${result.label[0].toUpperCase()}${result.label.slice(1)}`;
  return `Your ${result.label}`;
}
