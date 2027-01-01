import type { FamilyData, Person } from "./types";

const ANCHORS = [
  { id: "I3", label: "Sammy" },
  { id: "I1", label: "Brooks" },
  { id: "I2", label: "Lottie" },
];

function neighbors(person: Person) {
  return [...person.parentIds, ...person.childIds, ...person.spouseIds, ...person.siblingIds];
}

export function relationTrail(data: FamilyData, personId: string): { id: string; name: string }[] {
  const people = new Map(data.people.map((person) => [person.id, person]));
  if (!people.has(personId)) return [];

  let best: string[] | null = null;
  for (const anchor of ANCHORS) {
    if (!people.has(anchor.id)) continue;
    const path = shortestPath(people, personId, anchor.id);
    if (!path) continue;
    if (!best || path.length < best.length) best = path;
    if (path.length <= 2) break;
  }
  const path = best ?? [personId];
  return path.map((id) => ({ id, name: people.get(id)?.displayName ?? id }));
}

function shortestPath(people: Map<string, Person>, from: string, to: string): string[] | null {
  if (from === to) return [from];
  const queue = [from];
  const prev = new Map<string, string | null>([[from, null]]);
  while (queue.length) {
    const current = queue.shift();
    if (!current) break;
    const person = people.get(current);
    if (!person) continue;
    for (const next of neighbors(person)) {
      if (prev.has(next) || !people.has(next)) continue;
      prev.set(next, current);
      if (next === to) {
        const path = [to];
        let walk: string | null = current;
        while (walk) {
          path.push(walk);
          walk = prev.get(walk) ?? null;
        }
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}
