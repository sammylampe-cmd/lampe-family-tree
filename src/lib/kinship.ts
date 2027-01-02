import type { FamilyData, Person } from "./types";

export const SAMMY_ID = "I3";
export const FRASIER_ID = "I6";

export type KinshipResult = {
  label: string;
  sentence: string;
  kind: "self" | "blood" | "adoptive" | "marriage" | "none";
  path: { id: string; name: string }[];
};

type Step = { id: string; depth: number; adoptive: boolean; prev: string | null };

const maps = new WeakMap<FamilyData, Map<string, Person>>();

function peopleMap(data: FamilyData) {
  let map = maps.get(data);
  if (!map) {
    map = new Map(data.people.map((person) => [person.id, person]));
    maps.set(data, map);
  }
  return map;
}

// The name used inside sentences, such as "Sammy Lampe" rather than the full formal name.
export function casualName(person: Person) {
  if (person.nameUnknown || person.childNamesOnly) return person.displayName;
  return person.surname ? `${person.shortName} ${person.surname}` : person.shortName;
}

function nameOf(people: Map<string, Person>, id: string) {
  return people.get(id)?.displayName ?? id;
}

export function possessive(name: string) {
  return name.endsWith("s") ? `${name}’` : `${name}’s`;
}

function ordinal(n: number) {
  const words = ["", "first", "second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];
  if (n < words.length) return words[n];
  const suffix = n % 10 === 1 && n % 100 !== 11 ? "st" : n % 10 === 2 && n % 100 !== 12 ? "nd" : n % 10 === 3 && n % 100 !== 13 ? "rd" : "th";
  return `${n}${suffix}`;
}

function timesRemoved(n: number) {
  if (n === 1) return "once removed";
  if (n === 2) return "twice removed";
  return `${n} times removed`;
}

function ancestorWord(depth: number, sex: string | null, side: "up" | "down") {
  const male = sex === "M";
  const female = sex === "F";
  if (side === "up") {
    if (depth === 1) return female ? "mother" : male ? "father" : "parent";
    if (depth === 2) return female ? "grandmother" : male ? "grandfather" : "grandparent";
    const prefix = depth === 3 ? "great-" : `${depth - 2}× great-`;
    return `${prefix}${female ? "grandmother" : male ? "grandfather" : "grandparent"}`;
  }
  if (depth === 1) return female ? "daughter" : male ? "son" : "child";
  if (depth === 2) return female ? "granddaughter" : male ? "grandson" : "grandchild";
  const prefix = depth === 3 ? "great-" : `${depth - 2}× great-`;
  return `${prefix}${female ? "granddaughter" : male ? "grandson" : "grandchild"}`;
}

function auntWord(sex: string | null, down: boolean) {
  if (down) return sex === "F" ? "niece" : sex === "M" ? "nephew" : "niece or nephew";
  return sex === "F" ? "aunt" : sex === "M" ? "uncle" : "aunt or uncle";
}

function walkAncestors(people: Map<string, Person>, startId: string) {
  const seen = new Map<string, Step>();
  const queue: Step[] = [{ id: startId, depth: 0, adoptive: false, prev: null }];
  seen.set(startId, queue[0]);
  while (queue.length) {
    const current = queue.shift();
    if (!current) break;
    const person = people.get(current.id);
    if (!person) continue;
    for (const link of person.parentLinks) {
      if (!people.has(link.id) || seen.has(link.id)) continue;
      const step: Step = {
        id: link.id,
        depth: current.depth + 1,
        adoptive: current.adoptive || link.type === "adoptive",
        prev: current.id,
      };
      seen.set(link.id, step);
      queue.push(step);
    }
  }
  return seen;
}

function pathFrom(seen: Map<string, Step>, ancestorId: string) {
  const path: string[] = [];
  let cursor: string | null = ancestorId;
  while (cursor) {
    path.push(cursor);
    cursor = seen.get(cursor)?.prev ?? null;
  }
  return path.reverse();
}

function sharedParentCount(a: Person, b: Person) {
  const parents = new Set(a.parentIds);
  return b.parentIds.filter((id) => parents.has(id)).length;
}

function bloodLabel(a: Person, b: Person, depthA: number, depthB: number, adoptive: boolean) {
  const prefix = !adoptive ? "" : depthA === 0 ? "adopted " : "adoptive ";
  if (depthA === 0) return `${prefix}${ancestorWord(depthB, b.sex, "down")}`.trim();
  if (depthB === 0) return `${prefix}${ancestorWord(depthA, b.sex, "up")}`.trim();
  if (depthA === 1 && depthB === 1) {
    const half = sharedParentCount(a, b) === 1 && a.parentIds.length > 1 && b.parentIds.length > 1 ? "half-" : "";
    const sib = b.sex === "F" ? "sister" : b.sex === "M" ? "brother" : "sibling";
    return `${half}${sib}`;
  }
  if (depthA === 1 && depthB === 2) return auntWord(b.sex, true);
  if (depthA === 2 && depthB === 1) return auntWord(b.sex, false);
  if (depthA === 1 || depthB === 1) {
    const removed = Math.abs(depthA - depthB) - 1;
    const base = auntWord(b.sex, depthB > depthA);
    const great = removed === 1 ? "great-" : `${removed}× great-`;
    return `${great}${base}`;
  }
  const cousin = Math.min(depthA, depthB) - 1;
  const removed = Math.abs(depthA - depthB);
  const base = `${ordinal(cousin)} cousin`;
  return removed ? `${base} ${timesRemoved(removed)}` : base;
}

function bloodRelation(people: Map<string, Person>, fromId: string, toId: string): KinshipResult | null {
  const from = people.get(fromId);
  const to = people.get(toId);
  if (!from || !to) return null;
  const fromAnc = walkAncestors(people, fromId);
  const toAnc = walkAncestors(people, toId);

  let best: { id: string; depthA: number; depthB: number; adoptive: boolean } | null = null;
  for (const [id, stepA] of fromAnc) {
    const stepB = toAnc.get(id);
    if (!stepB) continue;
    const adoptive = stepA.adoptive || stepB.adoptive;
    if (
      !best ||
      stepA.depth + stepB.depth < best.depthA + best.depthB ||
      (stepA.depth + stepB.depth === best.depthA + best.depthB && Math.max(stepA.depth, stepB.depth) < Math.max(best.depthA, best.depthB))
    ) {
      best = { id, depthA: stepA.depth, depthB: stepB.depth, adoptive };
    }
  }
  if (!best || (best.depthA === 0 && best.depthB === 0)) return null;

  const up = pathFrom(fromAnc, best.id);
  const down = pathFrom(toAnc, best.id).slice(1);
  const pathIds = [...up, ...down];
  const label = bloodLabel(from, to, best.depthA, best.depthB, best.adoptive);
  return {
    label,
    sentence: `${casualName(to)} is ${possessive(casualName(from))} ${label}.`,
    kind: best.adoptive ? "adoptive" : "blood",
    path: pathIds.map((id) => ({ id, name: nameOf(people, id) })),
  };
}

function spouseLabel(person: Person) {
  if (person.sex === "F") return "wife";
  if (person.sex === "M") return "husband";
  return "spouse";
}

function isSibling(label: string) {
  return label === "brother" || label === "sister" || label === "sibling" || label.startsWith("half-");
}

function inLawLabel(from: Person, to: Person, blood: KinshipResult, spouse: Person) {
  const plain = blood.label.replace(/^(adopted|adoptive) /, "");
  const adoptive = plain === blood.label ? "" : blood.label.startsWith("adopted ") ? "adopted " : "adoptive ";
  if (plain === "father" || plain === "mother" || plain === "parent") {
    return `${adoptive}${to.sex === "F" ? "mother-in-law" : to.sex === "M" ? "father-in-law" : "parent-in-law"}`;
  }
  if (plain === "son" || plain === "daughter" || plain === "child") {
    return `${adoptive}${to.sex === "F" ? "daughter-in-law" : to.sex === "M" ? "son-in-law" : "child-in-law"}`;
  }
  if (isSibling(blood.label)) {
    return to.sex === "F" ? "sister-in-law" : to.sex === "M" ? "brother-in-law" : "sibling-in-law";
  }
  return `${blood.label} by marriage, through ${casualName(spouse)}`;
}

export function relate(data: FamilyData, fromId: string, toId: string): KinshipResult {
  const people = peopleMap(data);
  const from = people.get(fromId);
  const to = people.get(toId);
  if (!from || !to) {
    return { label: "Relationship unknown", sentence: "Those two people are not both in the tree.", kind: "none", path: [] };
  }
  if (fromId === toId) {
    return {
      label: "the same person",
      sentence: `This is ${casualName(from)}.`,
      kind: "self",
      path: [{ id: from.id, name: from.displayName }],
    };
  }

  const blood = bloodRelation(people, fromId, toId);
  if (blood) return blood;

  if (from.spouseIds.includes(toId)) {
    const label = spouseLabel(to);
    return {
      label,
      sentence: `${casualName(to)} is ${possessive(casualName(from))} ${label}.`,
      kind: "marriage",
      path: [
        { id: from.id, name: from.displayName },
        { id: to.id, name: to.displayName },
      ],
    };
  }

  let best: KinshipResult | null = null;

  for (const spouseId of from.spouseIds) {
    const spouse = people.get(spouseId);
    const via = spouse ? bloodRelation(people, spouseId, toId) : null;
    if (!spouse || !via) continue;
    const label = inLawLabel(from, to, via, spouse);
    const path = [{ id: from.id, name: from.displayName }, ...via.path];
    const candidate: KinshipResult = {
      label,
      sentence: `${casualName(to)} is ${possessive(casualName(from))} ${label}.`,
      kind: "marriage",
      path,
    };
    if (!best || candidate.path.length < best.path.length) best = candidate;
  }

  for (const spouseId of to.spouseIds) {
    const spouse = people.get(spouseId);
    const via = spouse ? bloodRelation(people, fromId, spouseId) : null;
    if (!spouse || !via) continue;
    const near = isSibling(via.label) || ["son", "daughter", "child"].includes(via.label);
    const label = near ? inLawLabel(from, to, via, spouse) : `${spouseLabel(to)} of ${possessive(casualName(from))} ${via.label}`;
    const path = [...via.path, { id: to.id, name: to.displayName }];
    const candidate: KinshipResult = {
      label,
      sentence: near ? `${casualName(to)} is ${possessive(casualName(from))} ${label}.` : `${casualName(to)} is the ${label}.`,
      kind: "marriage",
      path,
    };
    if (!best || candidate.path.length < best.path.length) best = candidate;
  }

  if (best) return best;

  return {
    label: "no recorded relationship",
    sentence: `No relationship is recorded between ${casualName(from)} and ${casualName(to)}.`,
    kind: "none",
    path: [
      { id: from.id, name: from.displayName },
      { id: to.id, name: to.displayName },
    ],
  };
}

export function relationToAnchor(data: FamilyData, personId: string, anchorId: string) {
  return relate(data, anchorId, personId);
}
