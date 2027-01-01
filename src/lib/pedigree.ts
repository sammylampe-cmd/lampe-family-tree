import type { Family, Person } from "./types";

export const NODE_W = 112;
export const NODE_H = 124;

const COUPLE_GAP = 42;
const SIB_GAP = 26;
const BLOCK_GAP = 78;
const MARGIN_X = 96;
const BAR_LIFT = 28;

export type ChartLink = {
  key: string;
  d: string;
  kind: "marriage" | "descent" | "step";
  probable: boolean;
};

type FamilyUnit = {
  id: string;
  partners: string[];
  children: string[];
  probable: boolean;
};

type Block = {
  id: string;
  members: string[];
  anchor: number;
  generation: number;
  hostId: string | null;
  childIds: string[];
  peopleWidth: number;
  width: number;
  left: number;
};

function partnersOf(family: Family) {
  return [family.husband, family.wife].filter((id): id is string => Boolean(id));
}

function byBirth(a: Person, b: Person) {
  return (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id);
}

function marriageOrder(person: Person | undefined, spouseId: string) {
  return person?.spouseLinks.find((link) => link.id === spouseId)?.order ?? 99;
}

function married(familiesOf: Map<string, FamilyUnit[]>, a: string, b: string) {
  return (familiesOf.get(a) ?? []).some((unit) => unit.partners.includes(b));
}

export function layoutPedigree(people: Person[], families: Family[], visible: Set<string>, genY: Record<number, number>) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const units: FamilyUnit[] = [];
  for (const family of families) {
    if (family.onTree === false) continue;
    const partners = partnersOf(family).filter((id) => visible.has(id));
    const children = family.children.filter((id) => visible.has(id));
    if (!partners.length) continue;
    units.push({ id: family.id, partners, children, probable: family.confidence === "Probable" });
  }

  const home = new Map<string, string>();
  const familiesOf = new Map<string, FamilyUnit[]>();
  const unitById = new Map<string, FamilyUnit>();
  for (const unit of units) {
    unitById.set(unit.id, unit);
    for (const partner of unit.partners) {
      const list = familiesOf.get(partner) ?? [];
      list.push(unit);
      familiesOf.set(partner, list);
    }
    for (const child of unit.children) {
      if (!home.has(child)) home.set(child, unit.id);
    }
  }

  const generations = [...new Set([...visible].map((id) => byId.get(id)?.generation ?? 1))].sort((a, b) => b - a);
  const blocksByGen = new Map<number, Block[]>();
  const blockById = new Map<string, Block>();

  for (const generation of generations) {
    const members = [...visible].filter((id) => (byId.get(id)?.generation ?? 1) === generation);
    const grouped = new Map<string, string[]>();
    const inSiblingBlock = new Set<string>();
    for (const id of members) {
      const familyId = home.get(id);
      if (!familyId) continue;
      const list = grouped.get(familyId) ?? [];
      list.push(id);
      grouped.set(familyId, list);
      inSiblingBlock.add(id);
    }

    const blocks: Block[] = [];
    for (const [familyId, childIds] of grouped) {
      const siblings = childIds
        .map((id) => byId.get(id)!)
        .sort(byBirth)
        .map((person) => person.id);
      blocks.push(makeBlock(familyId, siblings, generation));
    }

    const floaters = new Set(members.filter((id) => !inSiblingBlock.has(id)));
    const used = new Set<string>();
    for (const block of blocks) {
      block.members = attachFloaters(block.members, floaters, used, familiesOf, byId);
    }

    const leftover = [...floaters].filter((id) => !used.has(id));
    const leftoverSet = new Set(leftover);
    for (const id of leftover) {
      if (used.has(id)) continue;
      const group = [id];
      used.add(id);
      for (let index = 0; index < group.length; index += 1) {
        for (const unit of familiesOf.get(group[index]) ?? []) {
          for (const partner of unit.partners) {
            if (!leftoverSet.has(partner) || used.has(partner)) continue;
            group.push(partner);
            used.add(partner);
          }
        }
      }
      const ordered = orderHousehold(group, byId, familiesOf);
      const unit = (familiesOf.get(id) ?? []).find((family) => family.partners.some((partner) => partner !== id && group.includes(partner)));
      blocks.push(makeBlock(`root-${unit?.id ?? id}`, ordered, generation));
    }

    joinCrossMarriages(blocks, familiesOf, home, byId);
    for (const block of blocks) {
      block.members = faceJoins(block, blocks, familiesOf, home);
    }
    const live = blocks.filter((block) => block.members.length);
    for (const block of live) {
      block.peopleWidth = packedWidth(block.members, familiesOf);
      blockById.set(block.id, block);
    }
    blocksByGen.set(generation, live);
  }

  assignHosts(blocksByGen, generations, unitById, home, blockById);
  for (const generation of [...generations].reverse()) {
    for (const block of blocksByGen.get(generation) ?? []) {
      block.width = measureBlock(block, blockById, unitById, familiesOf);
    }
  }

  const x = new Map<string, number>();
  placeGenerations(blocksByGen, generations, unitById, blockById, familiesOf, x, byId);
  separatePeople(blocksByGen, generations, x, familiesOf);

  let minX = Infinity;
  let maxX = -Infinity;
  for (const id of visible) {
    const value = x.get(id);
    if (value == null) continue;
    minX = Math.min(minX, value - NODE_W / 2);
    maxX = Math.max(maxX, value + NODE_W / 2);
  }
  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = NODE_W;
  }
  const shift = MARGIN_X - minX;
  for (const [id, value] of x) x.set(id, value + shift);

  return {
    x,
    links: buildLinks(units, byId, visible, x, genY),
    canvasW: Math.max(720, maxX - minX + MARGIN_X * 2),
    marriedIn: marriedInIds(people, units, visible),
  };
}

function makeBlock(id: string, members: string[], generation: number): Block {
  return { id, members, anchor: 0, generation, hostId: null, childIds: [], peopleWidth: 0, width: 0, left: Number.NaN };
}

function orderHousehold(ids: string[], byId: Map<string, Person>, familiesOf: Map<string, FamilyUnit[]>) {
  if (ids.length <= 2) return orderCouple(ids, byId);
  const anchor = ids.find((id) => (familiesOf.get(id) ?? []).filter((unit) => unit.partners.some((partner) => partner !== id && ids.includes(partner))).length > 1) ?? ids[0];
  const spouses = ids
    .filter((id) => id !== anchor)
    .sort((a, b) => marriageOrder(byId.get(anchor), a) - marriageOrder(byId.get(anchor), b) || a.localeCompare(b));
  if (!spouses.length) return [anchor];
  return [spouses[0], anchor, ...spouses.slice(1)];
}

function orderCouple(ids: string[], byId: Map<string, Person>) {
  return [...ids].sort((a, b) => {
    const left = byId.get(a);
    const right = byId.get(b);
    if (left?.sex === "M" && right?.sex !== "M") return -1;
    if (right?.sex === "M" && left?.sex !== "M") return 1;
    return (left?.displayName ?? a).localeCompare(right?.displayName ?? b);
  });
}

function attachFloaters(
  siblings: string[],
  floaters: Set<string>,
  used: Set<string>,
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
) {
  const members: string[] = [];
  for (const sibling of siblings) {
    const spouses = [...floaters]
      .filter((id) => !used.has(id) && married(familiesOf, sibling, id))
      .sort((a, b) => marriageOrder(byId.get(sibling), a) - marriageOrder(byId.get(sibling), b) || a.localeCompare(b));
    if (spouses.length === 1) {
      const spouse = spouses[0];
      const spouseOnLeft = byId.get(spouse)?.sex === "M" && byId.get(sibling)?.sex !== "M";
      if (spouseOnLeft) members.push(spouse, sibling);
      else members.push(sibling, spouse);
    } else if (spouses.length > 1) {
      members.push(spouses[0], sibling, ...spouses.slice(1));
    } else {
      members.push(sibling);
    }
    for (const spouse of spouses) used.add(spouse);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...members]) {
      const spouses = [...floaters]
        .filter((spouseId) => !used.has(spouseId) && married(familiesOf, id, spouseId))
        .sort((a, b) => marriageOrder(byId.get(id), a) - marriageOrder(byId.get(id), b) || a.localeCompare(b));
      for (const spouse of spouses) {
        const index = members.indexOf(id);
        const leftTaken = index > 0 && married(familiesOf, id, members[index - 1]);
        members.splice(leftTaken ? index + 1 : index, 0, spouse);
        used.add(spouse);
        grew = true;
      }
    }
  }
  return members;
}

function joinCrossMarriages(
  blocks: Block[],
  familiesOf: Map<string, FamilyUnit[]>,
  home: Map<string, string>,
  byId: Map<string, Person>,
) {
  const blockOf = (personId: string) => blocks.find((block) => block.members.includes(personId));
  for (const block of blocks) {
    block.anchor = block.members.reduce((sum, id) => sum + (byId.get(id)?.birthYear ?? 0), 0);
  }
  const seen = new Set<string>();
  const marriages: { unitId: string; a: string; b: string }[] = [];
  for (const block of blocks) {
    for (const personId of block.members) {
      if (!home.has(personId)) continue;
      for (const unit of familiesOf.get(personId) ?? []) {
        const partner = unit.partners.find((id) => id !== personId && home.has(id));
        if (!partner || seen.has(unit.id)) continue;
        const other = blockOf(partner);
        if (!other || other === block) continue;
        seen.add(unit.id);
        marriages.push({ unitId: unit.id, a: personId, b: partner });
      }
    }
  }

  for (const marriage of marriages) {
    const blockA = blockOf(marriage.a);
    const blockB = blockOf(marriage.b);
    if (!blockA || !blockB || blockA === blockB) continue;
    const host = blockA.members.length >= blockB.members.length ? marriage.a : marriage.b;
    const guest = host === marriage.a ? marriage.b : marriage.a;
    const hostBlock = blockOf(host);
    const guestBlock = blockOf(guest);
    if (!hostBlock || !guestBlock || hostBlock === guestBlock) continue;
    const moving = household(guestBlock.members, guest, familiesOf, home);
    guestBlock.members = guestBlock.members.filter((id) => !moving.includes(id));
    insertGroup(hostBlock.members, host, moving, guest, guestBlock.anchor < hostBlock.anchor, familiesOf);
  }
}

function insertGroup(
  members: string[],
  host: string,
  moving: string[],
  guest: string,
  preferLeft: boolean,
  familiesOf: Map<string, FamilyUnit[]>,
) {
  const index = members.indexOf(host);
  if (index < 0) {
    members.push(...moving);
    return;
  }
  const leftTaken = index > 0 && married(familiesOf, host, members[index - 1]);
  const rightTaken = index < members.length - 1 && married(familiesOf, host, members[index + 1]);
  let putLeft = preferLeft;
  if (putLeft && leftTaken && !rightTaken) putLeft = false;
  if (!putLeft && rightTaken && !leftTaken) putLeft = true;
  const others = moving.filter((id) => id !== guest);
  const ordered = putLeft ? [...others, guest] : [guest, ...others];
  members.splice(putLeft ? index : index + 1, 0, ...ordered);
}

function faceJoins(block: Block, blocks: Block[], familiesOf: Map<string, FamilyUnit[]>, home: Map<string, string>) {
  const others = blocks.filter((item) => item !== block);
  const joinTarget = (personId: string) => {
    if (home.get(personId) !== block.id && !block.id.startsWith("root-")) return null;
    for (const unit of familiesOf.get(personId) ?? []) {
      const partner = unit.partners.find((id) => id !== personId && others.some((other) => other.members.includes(id) && home.has(id)));
      if (partner) return partner;
    }
    return null;
  };
  const movers = block.members.filter((id) => (home.get(id) === block.id || block.id.startsWith("root-")) && joinTarget(id));
  if (!movers.length) return block.members;
  const left: string[] = [];
  const right: string[] = [];
  for (const id of movers) {
    const partner = joinTarget(id);
    const partnerBlock = others.find((other) => partner && other.members.includes(partner));
    const group = household(block.members, id, familiesOf, home);
    if (partnerBlock && partnerBlock.anchor <= block.anchor) left.push(...group);
    else right.push(...group);
  }
  const moved = new Set([...left, ...right]);
  const middle = block.members.filter((id) => !moved.has(id));
  return [...left, ...middle, ...right];
}

function household(members: string[], personId: string, familiesOf: Map<string, FamilyUnit[]>, home: Map<string, string>) {
  const index = members.indexOf(personId);
  if (index < 0) return [personId];
  const group = [personId];
  for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
    const id = members[cursor];
    if (home.has(id) || !married(familiesOf, personId, id)) break;
    group.unshift(id);
  }
  for (let cursor = index + 1; cursor < members.length; cursor += 1) {
    const id = members[cursor];
    if (home.has(id) || !married(familiesOf, personId, id)) break;
    group.push(id);
  }
  return group;
}

function packedWidth(members: string[], familiesOf: Map<string, FamilyUnit[]>) {
  if (!members.length) return 0;
  let width = NODE_W;
  for (let index = 1; index < members.length; index += 1) {
    width += (married(familiesOf, members[index - 1], members[index]) ? COUPLE_GAP : SIB_GAP) + NODE_W;
  }
  return width;
}

function placeMembers(members: string[], left: number, x: Map<string, number>, familiesOf: Map<string, FamilyUnit[]>) {
  let cursor = left;
  members.forEach((id, index) => {
    if (index > 0) cursor += married(familiesOf, members[index - 1], id) ? COUPLE_GAP : SIB_GAP;
    x.set(id, cursor + NODE_W / 2);
    cursor += NODE_W;
  });
}

function assignHosts(
  blocksByGen: Map<number, Block[]>,
  generations: number[],
  unitById: Map<string, FamilyUnit>,
  home: Map<string, string>,
  blockById: Map<string, Block>,
) {
  const blockOfPerson = new Map<string, Block>();
  for (const generation of generations) {
    for (const block of blocksByGen.get(generation) ?? []) {
      for (const id of block.members) blockOfPerson.set(id, block);
    }
  }
  for (const generation of generations) {
    for (const block of blocksByGen.get(generation) ?? []) {
      const familyId = home.get(block.members.find((id) => home.get(id) === block.id) ?? "") ?? (block.id.startsWith("root-") ? "" : block.id);
      const unit = unitById.get(familyId || block.id);
      if (!unit) continue;
      const parentBlocks = unit.partners.map((id) => blockOfPerson.get(id)).filter((item): item is Block => Boolean(item));
      if (!parentBlocks.length) continue;
      const shared = parentBlocks.find((item) => parentBlocks.every((other) => other === item));
      const host = shared ?? parentBlocks[0];
      block.hostId = host.id;
      host.childIds.push(block.id);
    }
  }
  for (const block of blockById.values()) {
    block.childIds.sort((a, b) => a.localeCompare(b));
  }
}

function splitHouseholds(members: string[], familiesOf: Map<string, FamilyUnit[]>) {
  const groups: string[][] = [];
  for (const id of members) {
    const current = groups[groups.length - 1];
    if (current?.some((member) => married(familiesOf, member, id))) current.push(id);
    else groups.push([id]);
  }
  return groups;
}

function householdChildren(block: Block, household: string[], blockById: Map<string, Block>, unitById: Map<string, FamilyUnit>) {
  return block.childIds
    .map((id) => blockById.get(id))
    .filter((child): child is Block => Boolean(child))
    .filter((child) => {
      const unit = unitById.get(child.id);
      if (!unit) return false;
      return unit.partners.some((partner) => household.includes(partner));
    })
    .sort((a, b) => childOrder(a, household, unitById) - childOrder(b, household, unitById) || a.id.localeCompare(b.id));
}

function childOrder(child: Block, household: string[], unitById: Map<string, FamilyUnit>) {
  const unit = unitById.get(child.id);
  const indexes = (unit?.partners ?? []).map((id) => household.indexOf(id)).filter((index) => index >= 0);
  if (!indexes.length) return household.length;
  return indexes.reduce((sum, index) => sum + index, 0) / indexes.length;
}

function measureBlock(
  block: Block,
  blockById: Map<string, Block>,
  unitById: Map<string, FamilyUnit>,
  familiesOf: Map<string, FamilyUnit[]>,
) {
  const households = splitHouseholds(block.members, familiesOf);
  let width = 0;
  households.forEach((household, index) => {
    if (index > 0) width += BLOCK_GAP;
    width += householdWidth(block, household, blockById, unitById, familiesOf);
  });
  return width;
}

function householdWidth(
  block: Block,
  household: string[],
  blockById: Map<string, Block>,
  unitById: Map<string, FamilyUnit>,
  familiesOf: Map<string, FamilyUnit[]>,
) {
  const scratch = new Map<string, number>();
  return placeHousehold(block, household, 0, blockById, unitById, familiesOf, scratch, false);
}

function placeGenerations(
  blocksByGen: Map<number, Block[]>,
  generations: number[],
  unitById: Map<string, FamilyUnit>,
  blockById: Map<string, Block>,
  familiesOf: Map<string, FamilyUnit[]>,
  x: Map<string, number>,
  byId: Map<string, Person>,
) {
  let cursor = 0;
  for (const generation of generations) {
    const blocks = [...(blocksByGen.get(generation) ?? [])].sort((a, b) => {
      const leftA = Number.isFinite(a.left) ? a.left : rootAnchor(a, byId);
      const leftB = Number.isFinite(b.left) ? b.left : rootAnchor(b, byId);
      return leftA - leftB || a.id.localeCompare(b.id);
    });
    for (const block of blocks) {
      if (!Number.isFinite(block.left)) {
        block.left = cursor;
        cursor += block.width + BLOCK_GAP;
      }
      layoutBlock(block, block.left, blockById, unitById, familiesOf, x);
      cursor = Math.max(cursor, block.left + block.width + BLOCK_GAP);
    }
  }
}

function layoutBlock(
  block: Block,
  left: number,
  blockById: Map<string, Block>,
  unitById: Map<string, FamilyUnit>,
  familiesOf: Map<string, FamilyUnit[]>,
  x: Map<string, number>,
) {
  let cursor = left;
  const households = splitHouseholds(block.members, familiesOf);
  households.forEach((household, index) => {
    if (index > 0) cursor += BLOCK_GAP;
    cursor += placeHousehold(block, household, cursor, blockById, unitById, familiesOf, x, true);
  });
}

function placeHousehold(
  block: Block,
  household: string[],
  left: number,
  blockById: Map<string, Block>,
  unitById: Map<string, FamilyUnit>,
  familiesOf: Map<string, FamilyUnit[]>,
  x: Map<string, number>,
  commit: boolean,
) {
  const children = householdChildren(block, household, blockById, unitById);
  const peopleWidth = packedWidth(household, familiesOf);
  placeMembers(household, left, x, familiesOf);
  let prevRight = Number.NEGATIVE_INFINITY;
  let minLeft = left;
  let maxRight = left + peopleWidth;
  for (const child of children) {
    const unit = unitById.get(child.id);
    const target = coupleMidpoint(unit, x) ?? left + peopleWidth / 2;
    let childLeft = target - child.width / 2;
    if (childLeft < prevRight + BLOCK_GAP) childLeft = prevRight + BLOCK_GAP;
    if (commit) child.left = childLeft;
    prevRight = childLeft + child.width;
    minLeft = Math.min(minLeft, childLeft);
    maxRight = Math.max(maxRight, childLeft + child.width);
  }
  const shift = left - minLeft;
  if (shift) {
    for (const id of household) {
      const current = x.get(id);
      if (current != null) x.set(id, current + shift);
    }
    if (commit) {
      for (const child of children) child.left += shift;
    }
  }
  return maxRight - minLeft;
}

function coupleMidpoint(unit: FamilyUnit | undefined, x: Map<string, number>) {
  const xs = (unit?.partners ?? []).map((id) => x.get(id)).filter((value): value is number => value != null);
  if (!xs.length) return null;
  return (Math.min(...xs) + Math.max(...xs)) / 2;
}

function rootAnchor(block: Block, byId: Map<string, Person>) {
  const person = byId.get(block.members.find((id) => byId.get(id)?.side === "sammy" || byId.get(id)?.side === "frasier") ?? block.members[0]);
  const side = person?.side === "sammy" ? 0 : person?.side === "both" ? 1 : 2;
  return side * 100000 + (person?.birthYear ?? 0);
}

function separatePeople(
  blocksByGen: Map<number, Block[]>,
  generations: number[],
  x: Map<string, number>,
  familiesOf: Map<string, FamilyUnit[]>,
) {
  for (const generation of generations) {
    const people = (blocksByGen.get(generation) ?? [])
      .flatMap((block) => block.members)
      .sort((a, b) => (x.get(a) ?? 0) - (x.get(b) ?? 0));
    for (let index = 1; index < people.length; index += 1) {
      const prev = people[index - 1];
      const id = people[index];
      const gap = married(familiesOf, prev, id) ? COUPLE_GAP : SIB_GAP;
      const minX = (x.get(prev) ?? 0) + NODE_W + gap;
      if ((x.get(id) ?? 0) + 0.5 < minX) x.set(id, minX);
    }
  }
}

function marriedInIds(people: Person[], units: FamilyUnit[], visible: Set<string>) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const ids = new Set<string>();
  for (const person of people) {
    if (!visible.has(person.id)) continue;
    if (person.parentIds.some((id) => visible.has(id))) continue;
    const partnerHasParent = units.some((unit) => {
      if (!unit.partners.includes(person.id)) return false;
      return unit.partners.some((partner) => partner !== person.id && (byId.get(partner)?.parentIds.some((id) => visible.has(id)) ?? false));
    });
    if (partnerHasParent) ids.add(person.id);
  }
  return ids;
}

function childIsStep(child: Person | undefined, partners: string[]) {
  if (!child) return false;
  return child.parentLinks.some((link) => partners.includes(link.id) && (link.type === "adoptive" || link.type === "step-parent"));
}

function buildLinks(
  units: FamilyUnit[],
  byId: Map<string, Person>,
  visible: Set<string>,
  x: Map<string, number>,
  genY: Record<number, number>,
) {
  const links: ChartLink[] = [];
  const bars: { unit: FamilyUnit; partners: string[]; children: string[]; y: number; midX: number; childY: number; left: number; right: number; lane: number }[] = [];
  for (const unit of units) {
    const partners = unit.partners.filter((id) => x.has(id));
    if (!partners.length) continue;
    const y = partners.reduce((sum, id) => sum + (genY[byId.get(id)?.generation ?? 1] ?? 1510), 0) / partners.length;
    let midX = x.get(partners[0]) ?? 0;
    if (partners.length === 2) {
      const left = (x.get(partners[0]) ?? 0) <= (x.get(partners[1]) ?? 0) ? partners[0] : partners[1];
      const right = left === partners[0] ? partners[1] : partners[0];
      const leftX = x.get(left) ?? 0;
      const rightX = x.get(right) ?? 0;
      midX = (leftX + rightX) / 2;
      links.push({
        key: `${unit.id}-marriage`,
        d: `M ${leftX + NODE_W / 2} ${y} H ${rightX - NODE_W / 2}`,
        kind: "marriage",
        probable: unit.probable,
      });
      const ring = 5;
      links.push({
        key: `${unit.id}-ring`,
        d: `M ${midX - ring} ${y} a ${ring} ${ring} 0 1 0 ${ring * 2} 0 a ${ring} ${ring} 0 1 0 ${-ring * 2} 0`,
        kind: "marriage",
        probable: unit.probable,
      });
    }

    const children = unit.children.filter((id) => visible.has(id) && x.has(id));
    if (!children.length) continue;
    const childY = genY[byId.get(children[0])?.generation ?? 1] ?? 1510;
    const childXs = children.map((id) => x.get(id) ?? 0);
    bars.push({
      unit,
      partners,
      children,
      y,
      midX,
      childY,
      left: Math.min(midX, ...childXs),
      right: Math.max(midX, ...childXs),
      lane: 0,
    });
  }

  const byChildY = new Map<number, typeof bars>();
  for (const bar of bars) {
    const list = byChildY.get(bar.childY) ?? [];
    list.push(bar);
    byChildY.set(bar.childY, list);
  }
  for (const list of byChildY.values()) {
    list.sort((a, b) => a.left - b.left || a.right - b.right);
    const laneRight = [Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const bar of list) {
      const lane = laneRight.findIndex((right) => bar.left > right + 8);
      bar.lane = lane < 0 ? 2 : lane;
      laneRight[bar.lane] = bar.right;
    }
  }

  for (const bar of bars) {
    const dropTop = bar.y + NODE_H / 2 - 4;
    const barY = bar.childY - NODE_H / 2 - BAR_LIFT - bar.lane * 12;
    links.push({
      key: `${bar.unit.id}-drop`,
      d: `M ${bar.midX} ${dropTop} V ${barY} M ${bar.left} ${barY} H ${bar.right}`,
      kind: bar.children.every((id) => childIsStep(byId.get(id), bar.partners)) ? "step" : "descent",
      probable: bar.unit.probable,
    });
    for (const child of bar.children) {
      const cx = x.get(child) ?? 0;
      links.push({
        key: `${bar.unit.id}-${child}`,
        d: `M ${cx} ${barY} V ${bar.childY - NODE_H / 2 + 2}`,
        kind: childIsStep(byId.get(child), bar.partners) ? "step" : "descent",
        probable: bar.unit.probable,
      });
    }
  }
  return links;
}
