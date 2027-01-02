import { graftAdded } from "./graft";
import { chartFromPositions, layoutCore, layoutPedigree, NODE_W } from "./pedigree";
import type { Family, Person } from "./types";

const COUPLE_GAP = 42;
const SIB_GAP = 26;
const GROUP_GAP = 36;
const COUPLE = NODE_W + COUPLE_GAP;

function sideOf(person: Person, byId: Map<string, Person>) {
  if (person.side === "both" || person.id === "I1" || person.id === "I2") return "both";
  if (person.side === "sammy" || person.side === "frasier") return person.side;
  for (const spouseId of person.spouseIds) {
    const spouse = byId.get(spouseId);
    if (spouse?.side === "sammy" || spouse?.side === "frasier") return spouse.side;
  }
  return "sammy";
}

function layoutSide(
  people: Person[],
  families: Family[],
  visible: Set<string>,
  rootId: string,
  outward: "left" | "right",
  genY: Record<number, number>,
) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const ped = layoutCore(people, families, visible, genY);
  const hops = new Map<string, number>([[rootId, 0]]);
  const queue = [rootId];
  for (let index = 0; index < queue.length; index += 1) {
    const person = byId.get(queue[index]);
    if (!person) continue;
    const next = (hops.get(person.id) ?? 0) + 1;
    for (const id of [...person.parentIds, ...person.childIds, ...person.spouseIds, ...person.siblingIds]) {
      if (!visible.has(id) || hops.has(id)) continue;
      hops.set(id, next);
      queue.push(id);
    }
  }

  const x = new Map<string, number>();
  const generations = [...new Set([...visible].map((id) => byId.get(id)?.generation ?? 1))];
  const componentsOn = (generation: number, positions: Map<string, number>) => {
    const row = [...visible].filter((id) => byId.get(id)?.generation === generation);
    const parent = new Map(row.map((id) => [id, id]));
    const find = (id: string): string => {
      const next = parent.get(id) ?? id;
      if (next === id) return id;
      const root = find(next);
      parent.set(id, root);
      return root;
    };
    for (const id of row) {
      const person = byId.get(id);
      if (!person) continue;
      for (const other of [...person.spouseIds, ...person.siblingIds]) {
        if (parent.has(other)) parent.set(find(other), find(id));
      }
      for (const parentId of person.parentIds) {
        for (const childId of byId.get(parentId)?.childIds ?? []) {
          if (byId.get(childId)?.generation === generation && parent.has(childId)) parent.set(find(childId), find(id));
        }
      }
    }
    const grouped = new Map<string, string[]>();
    for (const id of row) {
      const root = find(id);
      const list = grouped.get(root) ?? [];
      list.push(id);
      grouped.set(root, list);
    }
    return [...grouped.values()].map((members) => members.sort((a, b) => (positions.get(a) ?? 0) - (positions.get(b) ?? 0)));
  };

  for (const generation of generations) {
    const blocks = componentsOn(generation, ped.x);
    const rootBlock = blocks.find((block) => block.includes(rootId));
    if (rootBlock) {
      const rest = rootBlock.filter((id) => id !== rootId);
      rootBlock.splice(0, rootBlock.length, ...(outward === "left" ? [...rest, rootId] : [rootId, ...rest]));
    }
    const hop = (block: string[]) => Math.min(...block.map((id) => hops.get(id) ?? 99));
    const rest = blocks.filter((block) => block !== rootBlock);
    const sequence = outward === "left"
      ? [...rest.sort((a, b) => hop(b) - hop(a) || (ped.x.get(a[0]) ?? 0) - (ped.x.get(b[0]) ?? 0)), ...(rootBlock ? [rootBlock] : [])]
      : [...(rootBlock ? [rootBlock] : []), ...rest.sort((a, b) => hop(a) - hop(b) || (ped.x.get(a[0]) ?? 0) - (ped.x.get(b[0]) ?? 0))];

    if (outward === "right") {
      let cursor = 0;
      for (const block of sequence) {
        block.forEach((id, index) => {
          if (index) {
            const married = byId.get(block[index - 1])?.spouseIds.includes(id);
            cursor += NODE_W + (married ? COUPLE_GAP : SIB_GAP);
          }
          x.set(id, cursor);
        });
        cursor += NODE_W + GROUP_GAP;
      }
    } else {
      let cursor = 0;
      for (const block of [...sequence].reverse()) {
        let right = cursor;
        for (let index = block.length - 1; index >= 0; index -= 1) {
          const id = block[index];
          if (index < block.length - 1) {
            const married = byId.get(id)?.spouseIds.includes(block[index + 1]);
            right -= NODE_W + (married ? COUPLE_GAP : SIB_GAP);
          }
          x.set(id, right);
        }
        cursor = Math.min(...block.map((id) => x.get(id) ?? 0)) - (NODE_W + GROUP_GAP);
      }
    }
  }

  const rootX0 = x.get(rootId) ?? 0;
  for (const id of visible) x.set(id, (x.get(id) ?? 0) - rootX0);

  const moveBlockOver = (memberId: string, childIds: string[]) => {
    if (!x.has(memberId)) return;
    const generation = byId.get(memberId)?.generation ?? 1;
    const block = componentsOn(generation, x).find((item) => item.includes(memberId));
    if (!block || block.includes(rootId)) return;
    const childXs = childIds.filter((id) => x.has(id)).map((id) => x.get(id) ?? 0);
    if (!childXs.length) return;
    const ideal = (Math.min(...childXs) + Math.max(...childXs)) / 2;
    const mid = (Math.min(...block.map((id) => x.get(id) ?? 0)) + Math.max(...block.map((id) => x.get(id) ?? 0))) / 2;
    const delta = ideal - mid;
    if (Math.abs(delta) < 8) return;
    const nextMin = Math.min(...block.map((id) => x.get(id) ?? 0)) + delta;
    const nextMax = Math.max(...block.map((id) => x.get(id) ?? 0)) + delta;
    const blockers = componentsOn(generation, x).filter((other) => !other.some((id) => block.includes(id)) && other.some((id) => {
      const value = x.get(id) ?? 0;
      return value >= nextMin - NODE_W && value <= nextMax + NODE_W;
    }));
    const push = outward === "left" ? -1 : 1;
    for (const other of blockers) {
      if (other.includes(rootId)) return;
      const otherMin = Math.min(...other.map((id) => x.get(id) ?? 0));
      const otherMax = Math.max(...other.map((id) => x.get(id) ?? 0));
      const shiftBy = push < 0 ? nextMin - NODE_W - GROUP_GAP - otherMax : nextMax + NODE_W + GROUP_GAP - otherMin;
      for (const id of other) x.set(id, (x.get(id) ?? 0) + shiftBy);
    }
    for (const id of block) x.set(id, (x.get(id) ?? 0) + delta);
  };
  if (x.has("I21") && x.has("I10")) moveBlockOver("I21", ["I10", "I11", "I12"]);
  if (x.has("I75") && x.has("I57")) moveBlockOver("I75", ["I57", "I55", "I59", "I61", "I62", "I63", "I64"]);

  const seenSwap = new Set<string>();
  for (const id of visible) {
    for (const spouse of byId.get(id)?.spouseIds ?? []) {
      if (!visible.has(spouse) || !x.has(id) || !x.has(spouse)) continue;
      const key = [id, spouse].sort().join("|");
      if (seenSwap.has(key)) continue;
      seenSwap.add(key);
      if (Math.abs((x.get(id) ?? 0) - (x.get(spouse) ?? 0)) <= 170) continue;
      const generation = byId.get(id)?.generation ?? 1;
      const row = [...visible].filter((other) => byId.get(other)?.generation === generation).sort((a, b) => (x.get(a) ?? 0) - (x.get(b) ?? 0));
      const left = (x.get(id) ?? 0) < (x.get(spouse) ?? 0) ? id : spouse;
      const right = left === id ? spouse : id;
      const between = row.filter((other) => (x.get(other) ?? 0) > (x.get(left) ?? 0) + 1 && (x.get(other) ?? 0) < (x.get(right) ?? 0) - 1);
      if (between.length !== 1 || between[0] === rootId) continue;
      const swapWith = (x.get(spouse) ?? 0) > (x.get(id) ?? 0) ? spouse : id;
      const leftX = x.get(between[0]) ?? 0;
      const rightX = x.get(swapWith) ?? 0;
      x.set(between[0], rightX);
      x.set(swapWith, leftX);
    }
  }

  const separate = () => {
    for (const generation of generations) {
      for (const block of componentsOn(generation, x)) {
        const ordered = [...block].sort((a, b) => (x.get(a) ?? 0) - (x.get(b) ?? 0));
        let tight = false;
        for (let index = 1; index < ordered.length; index += 1) {
          if ((x.get(ordered[index]) ?? 0) - (x.get(ordered[index - 1]) ?? 0) < NODE_W + 8) tight = true;
        }
        if (!tight || !ordered.length) continue;
        if (outward === "left") {
          let right = Math.max(...ordered.map((id) => x.get(id) ?? 0));
          for (let index = ordered.length - 1; index >= 0; index -= 1) {
            if (index < ordered.length - 1) {
              const married = byId.get(ordered[index])?.spouseIds.includes(ordered[index + 1]);
              right -= NODE_W + (married ? COUPLE_GAP : SIB_GAP);
            }
            x.set(ordered[index], right);
          }
        } else {
          let left = Math.min(...ordered.map((id) => x.get(id) ?? 0));
          ordered.forEach((id, index) => {
            if (index) {
              const married = byId.get(ordered[index - 1])?.spouseIds.includes(id);
              left += NODE_W + (married ? COUPLE_GAP : SIB_GAP);
            }
            x.set(id, left);
          });
        }
      }
      const blocks = componentsOn(generation, x).sort((a, b) => Math.min(...a.map((id) => x.get(id) ?? 0)) - Math.min(...b.map((id) => x.get(id) ?? 0)));
      if (outward === "right") {
        for (let index = 1; index < blocks.length; index += 1) {
          const prevMax = Math.max(...blocks[index - 1].map((id) => x.get(id) ?? 0));
          const min = Math.min(...blocks[index].map((id) => x.get(id) ?? 0));
          if (min < prevMax + NODE_W + 8) {
            const delta = prevMax + NODE_W + SIB_GAP - min;
            for (const id of blocks[index]) x.set(id, (x.get(id) ?? 0) + delta);
          }
        }
      } else {
        for (let index = blocks.length - 2; index >= 0; index -= 1) {
          const nextMin = Math.min(...blocks[index + 1].map((id) => x.get(id) ?? 0));
          const max = Math.max(...blocks[index].map((id) => x.get(id) ?? 0));
          if (max > nextMin - NODE_W - 8) {
            const delta = nextMin - NODE_W - SIB_GAP - max;
            for (const id of blocks[index]) x.set(id, (x.get(id) ?? 0) + delta);
          }
        }
      }
      const rootX = x.get(rootId) ?? 0;
      for (const block of componentsOn(generation, x)) {
        if (block.includes(rootId)) continue;
        if (outward === "left") {
          const max = Math.max(...block.map((id) => x.get(id) ?? 0));
          if (max > rootX - (NODE_W + SIB_GAP)) {
            const delta = rootX - (NODE_W + SIB_GAP) - max;
            for (const id of block) x.set(id, (x.get(id) ?? 0) + delta);
          }
        } else {
          const min = Math.min(...block.map((id) => x.get(id) ?? 0));
          if (min < rootX + (NODE_W + SIB_GAP)) {
            const delta = rootX + (NODE_W + SIB_GAP) - min;
            for (const id of block) x.set(id, (x.get(id) ?? 0) + delta);
          }
        }
      }
      const again = componentsOn(generation, x).sort((a, b) => Math.min(...a.map((id) => x.get(id) ?? 0)) - Math.min(...b.map((id) => x.get(id) ?? 0)));
      if (outward === "right") {
        for (let index = 1; index < again.length; index += 1) {
          const prevMax = Math.max(...again[index - 1].map((id) => x.get(id) ?? 0));
          const min = Math.min(...again[index].map((id) => x.get(id) ?? 0));
          if (min < prevMax + NODE_W + 8) {
            const delta = prevMax + NODE_W + SIB_GAP - min;
            for (const id of again[index]) x.set(id, (x.get(id) ?? 0) + delta);
          }
        }
      } else {
        for (let index = again.length - 2; index >= 0; index -= 1) {
          const nextMin = Math.min(...again[index + 1].map((id) => x.get(id) ?? 0));
          const max = Math.max(...again[index].map((id) => x.get(id) ?? 0));
          if (max > nextMin - NODE_W - 8) {
            const delta = nextMin - NODE_W - SIB_GAP - max;
            for (const id of again[index]) x.set(id, (x.get(id) ?? 0) + delta);
          }
        }
      }
    }
  };
  separate();

  const seenFinal = new Set<string>();
  for (const id of visible) {
    for (const spouse of byId.get(id)?.spouseIds ?? []) {
      if (!visible.has(spouse) || !x.has(id) || !x.has(spouse)) continue;
      const key = [id, spouse].sort().join("|");
      if (seenFinal.has(key)) continue;
      seenFinal.add(key);
      if (Math.abs((x.get(id) ?? 0) - (x.get(spouse) ?? 0)) <= 170) continue;
      const spouseSiblings = byId.get(spouse)?.siblingIds.filter((sib) => visible.has(sib)).length ?? 0;
      const mover = spouseSiblings === 0 ? spouse : id;
      const keeper = mover === spouse ? id : spouse;
      if (mover === rootId || !x.has(mover) || !x.has(keeper)) continue;
      const side = outward === "left" ? -1 : 1;
      const target = (x.get(keeper) ?? 0) + side * COUPLE;
      const generation = byId.get(mover)?.generation ?? 1;
      for (const block of componentsOn(generation, x)) {
        if (block.includes(mover) || block.includes(keeper) || block.includes(rootId)) continue;
        if (block.some((member) => Math.abs((x.get(member) ?? 0) - target) < NODE_W + 8)) {
          for (const member of block) x.set(member, (x.get(member) ?? 0) + side * COUPLE);
        }
      }
      x.set(mover, target);
    }
  }
  separate();
  return x;
}

export function layoutEveryone(
  people: Person[],
  families: Family[],
  visible: Set<string>,
  genY: Record<number, number>,
) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const sammyVisible = new Set<string>();
  const frasierVisible = new Set<string>();
  for (const id of visible) {
    const person = byId.get(id);
    if (!person) continue;
    const side = sideOf(person, byId);
    if (side === "sammy") sammyVisible.add(id);
    if (side === "frasier") frasierVisible.add(id);
  }
  if (!sammyVisible.has("I3") || !frasierVisible.has("I6")) {
    return layoutPedigree(people, families, visible, genY);
  }

  const side = (ids: Set<string>, root: string, dir: -1 | 1) => graftAdded(people, families, ids,
    (p, f, v) => ({ x: layoutSide(p, f, v, root, dir < 0 ? "left" : "right", genY) }), (x) => ({ x }), dir).x;
  const left = side(sammyVisible, "I3", -1);
  const right = side(frasierVisible, "I6", 1);
  const x = new Map<string, number>();
  const half = COUPLE / 2;
  for (const [id, value] of left) x.set(id, value - half);
  for (const [id, value] of right) x.set(id, value + half);

  const kids = ["I1", "I2"].filter((id) => visible.has(id));
  const mid = ((x.get("I3") ?? 0) + (x.get("I6") ?? 0)) / 2;
  if (kids.length === 2) {
    x.set("I1", mid - (NODE_W + SIB_GAP) / 2);
    x.set("I2", mid + (NODE_W + SIB_GAP) / 2);
  } else if (kids.length === 1) {
    x.set(kids[0], mid);
  }
  for (const id of visible) if (!x.has(id)) x.set(id, mid);

  return chartFromPositions(people, families, visible, x, genY);
}
