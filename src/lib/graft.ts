import type { Family, Person } from "./types";

// Relatives found in later research (I800 and up) are seated beside the
// established layout, so adding them never rearranges the core of the tree.
export const isAdded = (id: string) => Number(id.slice(1)) >= 800;

const COUPLE = 154;
const SIB = 138;

type Layout = { x: Map<string, number> };

export function graftAdded<T extends Layout>(
  people: Person[],
  families: Family[],
  visible: Set<string>,
  base: (people: Person[], families: Family[], visible: Set<string>) => T,
  finish: (x: Map<string, number>) => T,
  only?: -1 | 1,
): T {
  const added = [...visible].filter(isAdded);
  const core = new Set([...visible].filter((id) => !isAdded(id)));
  if (!added.length || !core.size) return base(people, families, visible);
  const keep = (ids: string[]) => ids.filter((id) => !isAdded(id));
  const keepL = <L extends { id: string }>(l: L[]) => l.filter((k) => !isAdded(k.id));
  const corePeople = people.filter((p) => !isAdded(p.id)).map((p) => ({
    ...p,
    parentIds: keep(p.parentIds), childIds: keep(p.childIds), spouseIds: keep(p.spouseIds), siblingIds: keep(p.siblingIds),
    parentLinks: keepL(p.parentLinks), childLinks: keepL(p.childLinks), spouseLinks: keepL(p.spouseLinks),
  }));
  const coreFamilies = families
    .filter((f) => !isAdded(f.husband ?? "") && !isAdded(f.wife ?? ""))
    .map((f) => ({ ...f, children: keep(f.children) }));
  const x = new Map(base(corePeople, coreFamilies, core).x);
  for (const id of [...x.keys()]) if (!core.has(id)) x.delete(id);

  const byId = new Map(people.map((p) => [p.id, p]));
  const gen = (id: string) => byId.get(id)!.generation;
  const at = (id: string) => x.get(id)!;
  const row = (g: number) => [...x.keys()].filter((id) => gen(id) === g).sort((a, b) => at(a) - at(b));
  const wed = (a?: string, b?: string) => Boolean(a && b && byId.get(a)!.spouseIds.includes(b));
  const mid = (ids: string[]) => ids.reduce((s, id) => s + at(id), 0) / ids.length;
  const roots = ["I3", "I6"].filter((id) => core.has(id));
  const anchorX = mid(roots.length ? roots : [...core]);
  const outward = (v: number): -1 | 1 => only ?? (v < anchorX ? -1 : 1);

  // Make room on one row only, moving whichever side has fewer people.
  // Returns how far the opened gap itself moved.
  const open = (g: number, cut: number, dir: -1 | 1, width: number) => {
    const r = row(g);
    const beyond = r.filter((id) => (at(id) - cut) * dir >= 0);
    if (only || beyond.length * 2 <= r.length) {
      for (const id of beyond) x.set(id, at(id) + dir * width);
      return 0;
    }
    for (const id of r) if ((at(id) - cut) * dir < 0) x.set(id, at(id) - dir * width);
    return -dir * width;
  };

  const seat = (block: string[], left: number, dir: -1 | 1, force = false) => {
    const g = gen(block[0]);
    const width = (block.length - 1) * COUPLE;
    const r = row(g);
    const hit = r.filter((id) => at(id) > left - SIB && at(id) < left + width + SIB);
    let start = left;
    if (hit.length || force) {
      if (force) {
        const cut = dir > 0 ? left - COUPLE / 2 : left + width + COUPLE / 2;
        const next = dir > 0 ? r.find((id) => at(id) > cut) : [...r].reverse().find((id) => at(id) < cut);
        const need = next ? (dir > 0 ? left + width + SIB - at(next) : at(next) - (left - SIB)) : 0;
        if (need > 0) start += open(g, cut, dir, need);
      } else {
        // Slide to the nearest outer edge of whatever block is in the way.
        const edgeAt = (d: -1 | 1) => at(edgeOf(d > 0 ? hit[hit.length - 1] : hit[0], d));
        if (!only && Math.abs(edgeAt(-dir as -1 | 1) - (left + width / 2)) < Math.abs(edgeAt(dir) - (left + width / 2))) dir = -dir as -1 | 1;
        const edge = edgeAt(dir);
        const i = r.findIndex((id) => at(id) === edge);
        start = dir > 0 ? edge + SIB : edge - SIB - width;
        const next = r[i + dir];
        const need = next ? (dir > 0 ? start + width + SIB - at(next) : at(next) - (start - SIB)) : 0;
        if (need > 0) start += open(g, edge + dir, dir, need);
      }
    }
    block.forEach((id, i) => x.set(id, start + i * COUPLE));
  };

  const pending = new Set(added);
  const placed = (ids: string[]) => ids.filter((id) => x.has(id));
  const withMates = (id: string): string[] => {
    pending.delete(id);
    const mates = byId.get(id)!.spouseIds.filter((m) => pending.has(m) && gen(m) === gen(id)).slice(0, 2);
    mates.forEach((m) => pending.delete(m));
    if (mates.length === 2) return [mates[0], id, mates[1]];
    if (!mates.length) return [id];
    return byId.get(id)!.sex === "F" ? [mates[0], id] : [id, mates[0]];
  };
  const beside = (block: string[], host: string, dir: -1 | 1, gap: number) => {
    const width = (block.length - 1) * COUPLE;
    seat(block, dir > 0 ? at(host) + gap : at(host) - gap - width, dir, true);
  };
  // Walk to the end of the family group the host sits in.
  const edgeOf = (host: string, dir: -1 | 1) => {
    const r = row(gen(host));
    const group = new Set([host]);
    for (const id of group) {
      const p = byId.get(id)!;
      for (const n of [...p.spouseIds, ...p.siblingIds, ...p.parentIds.flatMap((q) => byId.get(q)?.childIds ?? [])]) {
        if (x.has(n) && gen(n) === p.generation) group.add(n);
      }
    }
    let i = r.indexOf(host), end = i;
    for (; r[i + dir] && Math.abs(at(r[i + dir]) - at(r[end])) < 900; i += dir) if (group.has(r[i + dir])) end = i + dir;
    return r[end];
  };
  const freeSide = (host: string): -1 | 1 => {
    const r = row(gen(host)), i = r.indexOf(host);
    const taken = (d: number) => Boolean(r[i + d]) && wed(host, r[i + d]) && Math.abs(at(r[i + d]) - at(host)) < 200;
    const d = outward(at(host)), o = -d as -1 | 1;
    if (only && edgeOf(host, o) === host) return d;
    if (taken(d) !== taken(o)) return taken(d) ? o : d;
    return edgeOf(host, o) === host && edgeOf(host, d) !== host ? o : d;
  };
  // Prefer the end of a sibling group that is closer to the parents.
  const nearEnd = (host: string, c: number): -1 | 1 => {
    if (only) return only;
    return Math.abs(at(edgeOf(host, -1)) - c) < Math.abs(at(edgeOf(host, 1)) - c) ? -1 : 1;
  };

  const order = added.map((id) => byId.get(id)!).sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999)).map((p) => p.id);
  const rules: ((p: Person) => boolean)[] = [
    // A spouse sits right beside their partner.
    (p) => {
      const host = placed(p.spouseIds).find((s) => gen(s) === p.generation);
      if (!host) return false;
      pending.delete(p.id);
      beside([p.id], host, freeSide(host), COUPLE);
      return true;
    },
    // New parents sit above their children.
    (p) => {
      const kids = placed(p.childIds);
      if (!kids.length) return false;
      const b = withMates(p.id), c = mid(kids);
      seat(b, c - ((b.length - 1) * COUPLE) / 2, outward(c));
      return true;
    },
    // New children join their siblings or sit below their parents.
    (p) => {
      const parents = placed(p.parentIds);
      const sibs = placed([...p.siblingIds, ...parents.flatMap((q) => byId.get(q)!.childIds)]).filter((s) => gen(s) === p.generation);
      if (!parents.length && !sibs.length) return false;
      const c = mid(parents.length ? parents : sibs);
      const host = sibs.reduce<string | undefined>((a, s) => (!a || Math.abs(at(s) - c) < Math.abs(at(a) - c) ? s : a), undefined);
      const d = host ? nearEnd(host, c) : outward(c);
      const b = withMates(p.id);
      if (b.length === 2 && b[d > 0 ? 0 : 1] !== p.id) b.reverse();
      if (host) {
        beside(b, edgeOf(host, d), d, SIB);
      } else seat(b, c - ((b.length - 1) * COUPLE) / 2, d);
      return true;
    },
  ];
  while (pending.size) {
    const done = rules.some((rule) => order.some((id) => pending.has(id) && rule(byId.get(id)!)));
    if (!done) {
      const id = [...pending][0];
      const r = row(gen(id)), d = only ?? 1;
      const edge = r.length ? at(d > 0 ? r[r.length - 1] : r[0]) : 0;
      const b = withMates(id);
      b.forEach((m, i) => x.set(m, edge + d * (SIB + 40 + i * COUPLE)));
    }
  }
  return finish(x);
}
