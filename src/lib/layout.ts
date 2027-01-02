import type { FamilyData, FilterId, Person } from "./types";
import { layoutEveryone } from "./everyone-layout";
import { layoutPedigree, type ChartLink } from "./pedigree";

export const NODE_W = 112;
export const NODE_H = 124;
export type { ChartLink };

const SLOT = NODE_W + 22;
const MARGIN_X = 168;

const GEN_Y: Record<number, number> = {
  8: 110,
  7: 310,
  6: 510,
  5: 710,
  4: 910,
  3: 1110,
  2: 1310,
  1: 1510,
};

export type Placed = Person & { x: number; y: number; hiddenFamily: number; faded?: boolean; marriedIn?: boolean };

export type Cluster = {
  id: string;
  label: string;
  open: boolean;
  hiddenCount: number;
  memberIds: string[];
};

export type SideId = "sammy" | "frasier";

export type LayoutOptions = {
  filter: FilterId;
  openBranches: ReadonlySet<string>;
  openFamilies: ReadonlySet<string>;
  showEveryone?: boolean;
  side?: SideId | null;
};

const SIDE_ROOT: Record<SideId, string> = {
  sammy: "I3",
  frasier: "I6",
};

const BRIDGE_IDS = ["I3", "I6", "I1", "I2"];

export type TreeLayout = {
  nodes: Placed[];
  clusters: Cluster[];
  canvasW: number;
  canvasH: number;
  visibleIds: Set<string>;
  links?: ChartLink[];
};

export function matchesFilter(person: Person, filter: FilterId) {
  if (person.hideFromTree) return false;
  if (filter === "all") return true;
  if (filter === "sammy") return person.side === "sammy" || person.side === "both";
  if (filter === "frasier") return person.side === "frasier" || person.side === "both";
  if (filter === "direct") return person.directLine;
  return person.laviageNathan;
}

function inScope(person: Person, filter: FilterId, byId: Map<string, Person>) {
  if (person.hideFromTree) return false;
  if (filter === "direct") return true;
  if (matchesFilter(person, filter)) return true;
  return person.spouseIds.some((id) => {
    const spouse = byId.get(id);
    return Boolean(spouse && matchesFilter(spouse, filter));
  });
}

function branchKey(person: Person) {
  return person.branch || "Family";
}

function neighbors(person: Person) {
  return [...person.parentIds, ...person.childIds, ...person.spouseIds, ...person.siblingIds];
}

function anchorIds(data: FamilyData) {
  const byId = new Map(data.people.map((person) => [person.id, person]));
  const ids = new Set<string>();
  for (const person of data.people) {
    if (person.hideFromTree || !person.directLine) continue;
    ids.add(person.id);
    for (const spouseId of person.spouseIds) {
      const spouse = byId.get(spouseId);
      if (spouse && !spouse.hideFromTree) ids.add(spouse.id);
    }
  }
  return ids;
}

function sideAnchorIds(data: FamilyData, side: SideId) {
  const allowed = sidePeople(data, side);
  const byId = new Map(data.people.map((person) => [person.id, person]));
  const ids = new Set<string>();
  for (const person of data.people) {
    if (!allowed.has(person.id) || person.hideFromTree) continue;
    if (!person.directLine && !BRIDGE_IDS.includes(person.id)) continue;
    ids.add(person.id);
    for (const spouseId of person.spouseIds) {
      const spouse = byId.get(spouseId);
      if (spouse && allowed.has(spouse.id) && !spouse.hideFromTree) ids.add(spouse.id);
    }
  }
  return ids;
}

function hopMap(data: FamilyData, anchors: Set<string>) {
  const byId = new Map(data.people.map((person) => [person.id, person]));
  const hops = new Map<string, number>();
  const queue: string[] = [];
  for (const id of anchors) {
    hops.set(id, 0);
    queue.push(id);
  }
  for (let index = 0; index < queue.length; index += 1) {
    const current = byId.get(queue[index]);
    if (!current) continue;
    const nextHop = (hops.get(current.id) ?? 0) + 1;
    for (const nextId of neighbors(current)) {
      if (hops.has(nextId) || !byId.has(nextId)) continue;
      hops.set(nextId, nextHop);
      queue.push(nextId);
    }
  }
  return hops;
}

export function sidePeople(data: FamilyData, side: SideId) {
  const byId = new Map(data.people.map((person) => [person.id, person]));
  const rootId = SIDE_ROOT[side];
  const blood = new Set<string>();
  const ancestors: string[] = [];
  const ancestorStack = [rootId];
  while (ancestorStack.length) {
    const id = ancestorStack.pop()!;
    if (blood.has(id) || !byId.has(id)) continue;
    blood.add(id);
    ancestors.push(id);
    for (const parentId of byId.get(id)!.parentIds) ancestorStack.push(parentId);
  }

  const descend = (startId: string) => {
    const stack = [startId];
    while (stack.length) {
      const id = stack.pop()!;
      const person = byId.get(id);
      if (!person) continue;
      for (const childId of person.childIds) {
        if (blood.has(childId) || !byId.has(childId)) continue;
        blood.add(childId);
        stack.push(childId);
      }
    }
  };
  for (const id of ancestors) descend(id);

  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...blood]) {
      const person = byId.get(id);
      if (!person) continue;
      for (const siblingId of person.siblingIds) {
        if (blood.has(siblingId) || !byId.has(siblingId)) continue;
        blood.add(siblingId);
        descend(siblingId);
        grew = true;
      }
    }
  }

  const visible = new Set(blood);
  for (const id of blood) {
    const person = byId.get(id);
    if (!person) continue;
    for (const spouseId of person.spouseIds) {
      if (byId.has(spouseId)) visible.add(spouseId);
    }
  }
  for (const family of data.families) {
    const partners = [family.husband, family.wife].filter((id): id is string => Boolean(id));
    if (partners.some((id) => visible.has(id))) {
      for (const id of partners) {
        if (byId.has(id)) visible.add(id);
      }
    }
  }
  for (const id of BRIDGE_IDS) {
    if (byId.has(id)) visible.add(id);
  }
  return visible;
}

function inLayoutScope(
  person: Person,
  options: LayoutOptions,
  byId: Map<string, Person>,
  sideSet: Set<string> | null,
) {
  if (person.hideFromTree) return false;
  if (sideSet) return sideSet.has(person.id);
  return inScope(person, options.filter, byId);
}

export function visiblePeople(data: FamilyData, options: LayoutOptions) {
  const byId = new Map(data.people.map((person) => [person.id, person]));
  const sideSet = options.side ? sidePeople(data, options.side) : null;
  const anchors = options.side ? sideAnchorIds(data, options.side) : anchorIds(data);
  const hops = hopMap(data, anchors);
  const visible = new Set<string>();

  if (options.showEveryone) {
    for (const person of data.people) {
      if (sideSet && !sideSet.has(person.id)) continue;
      visible.add(person.id);
    }
    return { visible, anchors, hops, byId };
  }

  for (const person of data.people) {
    if (!anchors.has(person.id) || !inLayoutScope(person, options, byId, sideSet)) continue;
    visible.add(person.id);
  }

  const addIfScoped = (id: string) => {
    const person = byId.get(id);
    if (!person || !inLayoutScope(person, options, byId, sideSet)) return;
    visible.add(id);
  };

  for (const person of data.people) {
    if (visible.has(person.id) || !inLayoutScope(person, options, byId, sideSet)) continue;
    if (!options.openBranches.has(branchKey(person))) continue;
    visible.add(person.id);
  }

  let grew = true;
  while (grew) {
    grew = false;
    for (const personId of options.openFamilies) {
      const person = byId.get(personId);
      if (!person || !visible.has(person.id)) continue;
      for (const relatedId of [...person.childIds, ...person.spouseIds]) {
        if (visible.has(relatedId)) continue;
        const before = visible.size;
        addIfScoped(relatedId);
        if (visible.size > before) grew = true;
      }
    }
    for (const id of [...visible]) {
      const person = byId.get(id);
      if (!person) continue;
      for (const spouseId of person.spouseIds) {
        if (visible.has(spouseId)) continue;
        const spouse = byId.get(spouseId);
        if (!spouse || !inLayoutScope(spouse, options, byId, sideSet)) continue;
        visible.add(spouseId);
        grew = true;
      }
    }
    for (const family of data.families) {
      const partners = [family.husband, family.wife].filter((id): id is string => Boolean(id));
      if (!partners.some((id) => visible.has(id))) continue;
      for (const id of partners) {
        if (visible.has(id)) continue;
        const partner = byId.get(id);
        if (!partner || !inLayoutScope(partner, options, byId, sideSet)) continue;
        visible.add(id);
        grew = true;
      }
    }
  }

  return { visible, anchors, hops, byId };
}

export function planReveal(data: FamilyData, personId: string, filter: FilterId, side?: SideId | null) {
  const byId = new Map(data.people.map((person) => [person.id, person]));
  const person = byId.get(personId);
  const branches = new Set<string>();
  const families = new Set<string>();
  if (!person || person.hideFromTree) return { branches, families };
  const sideSet = side ? sidePeople(data, side) : null;
  if (sideSet && !sideSet.has(person.id)) return { branches, families };
  const anchors = side ? sideAnchorIds(data, side) : anchorIds(data);
  if (anchors.has(person.id) && (sideSet ? sideSet.has(person.id) : inScope(person, filter, byId))) {
    return { branches, families };
  }

  branches.add(branchKey(person));
  const queue = [person.id];
  const seen = new Set<string>([person.id]);
  while (queue.length) {
    const current = byId.get(queue.shift()!);
    if (!current) continue;
    branches.add(branchKey(current));
    for (const parentId of current.parentIds) {
      families.add(parentId);
      const parent = byId.get(parentId);
      if (parent) branches.add(branchKey(parent));
      if (!seen.has(parentId)) {
        seen.add(parentId);
        queue.push(parentId);
      }
    }
    for (const spouseId of current.spouseIds) {
      families.add(spouseId);
      families.add(current.id);
      const spouse = byId.get(spouseId);
      if (spouse) branches.add(branchKey(spouse));
      if (!seen.has(spouseId)) {
        seen.add(spouseId);
        queue.push(spouseId);
      }
    }
  }
  return { branches, families };
}

function sideRank(person: Person) {
  if (person.side === "sammy") return 0;
  if (person.side === "both") return 1;
  return 2;
}

function orderRow(row: Person[]) {
  const byId = new Map(row.map((person) => [person.id, person]));
  const placed = new Set<string>();
  const ordered: Person[] = [];
  for (const person of row) {
    if (placed.has(person.id)) continue;
    ordered.push(person);
    placed.add(person.id);
    for (const spouseId of person.spouseIds) {
      const spouse = byId.get(spouseId);
      if (!spouse || placed.has(spouse.id)) continue;
      ordered.push(spouse);
      placed.add(spouse.id);
    }
  }
  return ordered;
}

export function layoutTree(data: FamilyData, options: LayoutOptions): TreeLayout {
  const { visible, anchors, byId } = visiblePeople(data, options);
  const generations = [8, 7, 6, 5, 4, 3, 2, 1];
  const rows = new Map<number, Person[]>();
  const everyoneView = options.filter === "all" && !options.side && visible.has("I3") && visible.has("I6");
  const pedigree = everyoneView
    ? layoutEveryone(data.people, data.families, visible, GEN_Y)
    : layoutPedigree(data.people, data.families, visible, GEN_Y);
  let widest = 1;

  for (const generation of generations) {
    const row = pedigree
      ? data.people.filter((person) => person.generation === generation && visible.has(person.id))
      : orderRow(
          data.people
            .filter((person) => person.generation === generation && visible.has(person.id))
            .sort((a, b) => {
              const side = sideRank(a) - sideRank(b);
              if (side) return side;
              const branch = branchKey(a).localeCompare(branchKey(b));
              if (branch) return branch;
              return a.displayName.localeCompare(b.displayName);
            }),
        );
    rows.set(generation, row);
    widest = Math.max(widest, row.length);
  }

  const canvasH = (GEN_Y[1] ?? 1510) + 180;
  const canvasW = pedigree ? pedigree.canvasW : Math.max(720, MARGIN_X * 2 + Math.max(widest - 1, 0) * SLOT + NODE_W);
  const placed = new Map<string, Placed>();
  const sideSet = options.side ? sidePeople(data, options.side) : null;

  for (const generation of generations) {
    const row = rows.get(generation) ?? [];
    const span = Math.max(row.length - 1, 0) * SLOT;
    const start = canvasW / 2 - span / 2;
    row.forEach((person, index) => {
      const hiddenFamily = options.showEveryone
        ? 0
        : [...person.childIds, ...person.spouseIds].filter((id) => {
            const related = byId.get(id);
            return related && inLayoutScope(related, options, byId, sideSet) && !visible.has(id);
          }).length;
      placed.set(person.id, {
        ...person,
        x: pedigree ? (pedigree.x.get(person.id) ?? canvasW / 2) : row.length === 1 ? canvasW / 2 : start + index * SLOT,
        y: GEN_Y[generation] ?? 1510,
        hiddenFamily,
        marriedIn: pedigree ? pedigree.marriedIn.has(person.id) : false,
      });
    });
  }

  const nodes = [...placed.values()];
  if (options.showEveryone) {
    return { nodes, clusters: [], canvasW, canvasH, visibleIds: visible, links: pedigree?.links };
  }
  const membersByBranch = new Map<string, Person[]>();
  for (const person of data.people) {
    if (!inLayoutScope(person, options, byId, sideSet) || anchors.has(person.id)) continue;
    const key = branchKey(person);
    const list = membersByBranch.get(key) ?? [];
    list.push(person);
    membersByBranch.set(key, list);
  }

  const clusters: Cluster[] = [];
  for (const [branch, members] of [...membersByBranch.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const hidden = members.filter((person) => !visible.has(person.id));
    if (!hidden.length && !options.openBranches.has(branch)) continue;
    clusters.push({
      id: branch,
      label: hidden.length ? `${branch} · ${hidden.length}` : branch,
      open: options.openBranches.has(branch),
      hiddenCount: hidden.length,
      memberIds: members.map((person) => person.id),
    });
  }

  return { nodes, clusters, canvasW, canvasH, visibleIds: visible, links: pedigree.links };
}

const FOCUS_SLOT = NODE_W + 14;
const FOCUS_COUPLE = NODE_W + 40;
const FOCUS_ROW = 168;

function byAge(a: Person, b: Person) {
  return (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.displayName.localeCompare(b.displayName);
}

function visibleRelatives(byId: Map<string, Person>, ids: string[], skip: Set<string>) {
  const people: Person[] = [];
  for (const id of ids) {
    if (skip.has(id)) continue;
    const person = byId.get(id);
    if (!person || person.hideFromTree) continue;
    skip.add(id);
    people.push(person);
  }
  return people;
}

export function layoutFocus(data: FamilyData, focusId: string, includeRing: boolean): TreeLayout {
  const byId = new Map(data.people.map((person) => [person.id, person]));
  const focus = byId.get(focusId);
  const empty = { nodes: [] as Placed[], clusters: [] as Cluster[], canvasW: 420, canvasH: 640, visibleIds: new Set<string>() };
  if (!focus) return empty;

  const taken = new Set<string>([focus.id]);
  const spouses = visibleRelatives(byId, focus.spouseIds, taken).sort((left, right) => {
    const order = (id: string) => focus.spouseLinks.find((link) => link.id === id)?.order ?? 99;
    return order(left.id) - order(right.id) || left.displayName.localeCompare(right.displayName);
  });
  const siblings = visibleRelatives(byId, focus.siblingIds, taken).sort(byAge);
  const parents = visibleRelatives(byId, focus.parentIds, taken).sort(byAge);
  const children = visibleRelatives(byId, focus.childIds, taken).sort(byAge);
  const grandparents: Person[] = [];
  const grandkids: Person[] = [];
  if (includeRing) {
    for (const parent of parents) grandparents.push(...visibleRelatives(byId, parent.parentIds, taken));
    for (const child of children) grandkids.push(...visibleRelatives(byId, child.childIds, taken));
    grandparents.sort(byAge);
    grandkids.sort(byAge);
  }

  const leftSiblings = siblings.filter((_, index) => index % 2 === 0);
  const rightSiblings = siblings.filter((_, index) => index % 2 === 1);
  const focusRow = spouses.length > 1
    ? [...leftSiblings, spouses[0], focus, ...spouses.slice(1), ...rightSiblings]
    : [...leftSiblings, focus, ...spouses, ...rightSiblings];
  const parentRow = orderFocusCouples(parents);
  const rows: { people: Person[]; faded: boolean }[] = [];
  if (grandparents.length) rows.push({ people: orderFocusCouples(grandparents), faded: true });
  if (parentRow.length) rows.push({ people: parentRow, faded: false });
  rows.push({ people: focusRow, faded: false });
  if (children.length) rows.push({ people: children, faded: false });
  if (grandkids.length) rows.push({ people: grandkids, faded: true });

  const widest = Math.max(1, ...rows.map((row) => row.people.length));
  const pad = NODE_W / 2 + 36;
  const provisional = Math.max(420, pad * 2 + (widest - 1) * FOCUS_COUPLE);
  const xOf = new Map<string, number>();
  const gapBetween = (left: Person, right: Person) =>
    left.spouseIds.includes(right.id) || right.spouseIds.includes(left.id) ? FOCUS_COUPLE : FOCUS_SLOT;

  const focusAt = focusRow.findIndex((person) => person.id === focus.id);
  xOf.set(focus.id, 0);
  for (let index = focusAt - 1; index >= 0; index -= 1) {
    xOf.set(focusRow[index].id, (xOf.get(focusRow[index + 1].id) ?? 0) - gapBetween(focusRow[index], focusRow[index + 1]));
  }
  for (let index = focusAt + 1; index < focusRow.length; index += 1) {
    xOf.set(focusRow[index].id, (xOf.get(focusRow[index - 1].id) ?? 0) + gapBetween(focusRow[index - 1], focusRow[index]));
  }

  const placeCentered = (people: Person[], anchor: number) => {
    if (!people.length) return;
    const gaps = people.slice(1).map((person, index) => gapBetween(people[index], person));
    const span = gaps.reduce((sum, gap) => sum + gap, 0);
    let cursor = anchor - span / 2;
    people.forEach((person, index) => {
      xOf.set(person.id, cursor);
      cursor += gaps[index] ?? 0;
    });
  };

  const marriageAnchor = (child: Person, fallback: number) => {
    const family = data.families.find((item) =>
      item.children.includes(child.id) &&
      [item.husband, item.wife].some((id) => id && xOf.has(id)),
    );
    const xs = [family?.husband, family?.wife]
      .map((id) => (id ? xOf.get(id) : undefined))
      .filter((value): value is number => value != null);
    if (!xs.length) return fallback;
    return xs.reduce((sum, value) => sum + value, 0) / xs.length;
  };

  const placeByMarriage = (people: Person[], fallback: number) => {
    const groups = new Map<number, Person[]>();
    for (const person of people) {
      const anchor = Math.round(marriageAnchor(person, fallback));
      const list = groups.get(anchor) ?? [];
      list.push(person);
      groups.set(anchor, list);
    }
    const placedGroups: { left: number; right: number }[] = [];
    for (const [anchor, group] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
      const gaps = group.slice(1).map((person, index) => gapBetween(group[index], person));
      const span = gaps.reduce((sum, gap) => sum + gap, 0);
      let left = anchor - span / 2;
      let right = anchor + span / 2;
      for (const prior of placedGroups) {
        if (left < prior.right + FOCUS_SLOT) {
          const push = prior.right + FOCUS_SLOT - left;
          left += push;
          right += push;
        }
      }
      let cursor = left;
      group.forEach((person, index) => {
        xOf.set(person.id, cursor);
        cursor += gaps[index] ?? 0;
      });
      placedGroups.push({ left, right });
    }
  };

  if (parentRow.length) {
    const bioFamily = data.families.find((family) =>
      family.children.includes(focus.id) &&
      Boolean(family.husband && family.wife) &&
      parentRow.some((person) => person.id === family.husband) &&
      parentRow.some((person) => person.id === family.wife),
    );
    if (bioFamily?.husband && bioFamily.wife) {
      const husband = parentRow.find((person) => person.id === bioFamily.husband);
      const wife = parentRow.find((person) => person.id === bioFamily.wife);
      if (husband && wife) {
        const remarried = [husband, wife].find((person) => person.spouseLinks.length > 1) ?? wife;
        const first = remarried.spouseLinks.find((link) => link.order === 1)?.id;
        const leftParent = first === husband.id || (first !== wife.id && husband.birthYear != null && wife.birthYear != null && husband.birthYear <= wife.birthYear) ? husband : wife;
        const rightParent = leftParent.id === husband.id ? wife : husband;
        xOf.set(leftParent.id, -FOCUS_COUPLE / 2);
        xOf.set(rightParent.id, FOCUS_COUPLE / 2);
        const extras = parentRow.filter((person) => person.id !== husband.id && person.id !== wife.id);
        let leftEdge = -FOCUS_COUPLE / 2;
        let rightEdge = FOCUS_COUPLE / 2;
        for (const extra of extras) {
          const beside = extra.spouseIds.includes(leftParent.id) ? leftParent : rightParent;
          if (beside.id === leftParent.id) {
            leftEdge -= FOCUS_COUPLE;
            xOf.set(extra.id, leftEdge);
          } else {
            rightEdge += FOCUS_COUPLE;
            xOf.set(extra.id, rightEdge);
          }
        }
      }
    } else {
      placeCentered(parentRow, 0);
    }
  }

  const parentAnchor = parentRow.length
    ? parentRow.reduce((sum, person) => sum + (xOf.get(person.id) ?? 0), 0) / parentRow.length
    : 0;
  if (grandparents.length) placeCentered(orderFocusCouples(grandparents), parentAnchor);
  if (children.length) placeByMarriage(children, 0);
  if (grandkids.length) placeByMarriage(grandkids, 0);

  const placed: Placed[] = [];
  rows.forEach((row, rowIndex) => {
    const y = 96 + rowIndex * FOCUS_ROW;
    row.people.forEach((person) => {
      placed.push({
        ...person,
        x: provisional / 2 + (xOf.get(person.id) ?? 0),
        y,
        hiddenFamily: 0,
        faded: row.faded,
      });
    });
  });

  const focusNode = placed.find((node) => node.id === focus.id);
  const focusX = focusNode?.x ?? provisional / 2;
  const left = focusX - Math.min(...placed.map((node) => node.x)) + pad;
  const right = Math.max(...placed.map((node) => node.x)) - focusX + pad;
  const half = Math.max(left, right, provisional / 2);
  const nodes = placed.map((node) => ({ ...node, x: node.x - focusX + half }));
  return {
    nodes,
    clusters: [],
    canvasW: half * 2,
    canvasH: 96 + Math.max(rows.length - 1, 0) * FOCUS_ROW + NODE_H + 48,
    visibleIds: new Set(nodes.map((node) => node.id)),
  };
}

function orderFocusCouples(people: Person[]) {
  const remaining = [...people];
  const ordered: Person[] = [];
  const remarried = remaining.filter((person) => person.spouseLinks.filter((link) => remaining.some((other) => other.id === link.id)).length > 1);
  const queue = [...remarried, ...remaining.filter((person) => !remarried.includes(person))];
  for (const person of queue) {
    if (!remaining.includes(person)) continue;
    const spouses = person.spouseLinks
      .filter((link) => remaining.some((other) => other.id === link.id))
      .sort((left, right) => (left.order ?? 99) - (right.order ?? 99))
      .map((link) => remaining.find((other) => other.id === link.id))
      .filter((other): other is Person => Boolean(other));
    if (spouses.length > 1) {
      ordered.push(spouses[0], person, ...spouses.slice(1));
      for (const member of [person, ...spouses]) {
        const index = remaining.indexOf(member);
        if (index >= 0) remaining.splice(index, 1);
      }
      continue;
    }
    if (spouses.length === 1) {
      ordered.push(person, spouses[0]);
      for (const member of [person, spouses[0]]) {
        const index = remaining.indexOf(member);
        if (index >= 0) remaining.splice(index, 1);
      }
      continue;
    }
    ordered.push(person);
    remaining.splice(remaining.indexOf(person), 1);
  }
  return ordered;
}

export function focusPoint(nodes: Placed[], canvasW: number, canvasH: number) {
  const kids = nodes.filter((node) => node.id === "I1" || node.id === "I2");
  if (!kids.length) return { x: canvasW / 2, y: canvasH / 2 };
  return {
    x: kids.reduce((sum, node) => sum + node.x, 0) / kids.length,
    y: kids.reduce((sum, node) => sum + node.y, 0) / kids.length - 40,
  };
}
