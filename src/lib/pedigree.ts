import { graftAdded } from "./graft";
import type { Family, Person } from "./types";

export const NODE_W = 112;
export const NODE_H = 124;

const COUPLE_GAP = 42;
const SIB_GAP = 26;
const GROUP_GAP = 36;
const BLOCK_GAP = 64;
const MARGIN_X = 96;
const BAR_LIFT = 28;

export type ChartLink = {
  key: string;
  d: string;
  kind: "marriage" | "descent" | "step";
  probable: boolean;
  label?: string;
  labelX?: number;
  labelY?: number;
};

type FamilyUnit = {
  id: string;
  partners: string[];
  children: string[];
  probable: boolean;
};

type Group = {
  id: string;
  blood: string[];
  row: string[];
  generation: number;
};

type Cluster = {
  id: string;
  groupIds: string[];
  row: string[];
  generation: number;
  childIds: string[];
  rowWidth: number;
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

export function layoutPedigree(people: Person[], families: Family[], visible: Set<string>, genY: Record<number, number>): ReturnType<typeof chartFromPositions> {
  return graftAdded(people, families, visible, (p, f, v) => layoutCore(p, f, v, genY), (x) => chartFromPositions(people, families, visible, x, genY));
}

export function layoutCore(people: Person[], families: Family[], visible: Set<string>, genY: Record<number, number>) {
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
  const childrenOfFamily = new Map<string, string[]>();
  for (const unit of units) {
    for (const partner of unit.partners) {
      const list = familiesOf.get(partner) ?? [];
      list.push(unit);
      familiesOf.set(partner, list);
    }
    const kids = unit.children.filter((id) => visible.has(id));
    childrenOfFamily.set(unit.id, kids);
    for (const child of kids) {
      if (!home.has(child)) home.set(child, unit.id);
    }
  }

  const groups = buildGroups(visible, byId, home, childrenOfFamily, familiesOf);
  let clusters = buildClusters(groups, familiesOf, byId);
  linkChildren(clusters, groups, byId);
  clusters = mergeParentClusters(clusters, groups, byId);
  linkChildren(clusters, groups, byId);

  const generations = [...new Set([...clusters.values()].map((cluster) => cluster.generation))].sort((a, b) => b - a);
  const x = new Map<string, number>();
  placeGenerations(clusters, groups, generations, familiesOf, byId, home, x);
  separatePeople(groups, generations, familiesOf, x);
  gatherSplitChildren(groups, familiesOf, byId, x);
  separatePeople(groups, generations, familiesOf, x);
  seatNearbySpouses(groups, generations, familiesOf, byId, x);
  separatePeople(groups, generations, familiesOf, x);
  seatLoneAncestors(groups, byId, x);
  separatePeople(groups, generations, familiesOf, x);
  seatLaterSpouses(familiesOf, byId, x);
  separatePeople(groups, generations, familiesOf, x);
  placeBergChildrenUnderParents(units, byId, x);
  separatePeople(groups, generations, familiesOf, x);
  seatLaterSpouses(familiesOf, byId, x);
  separatePeople(groups, generations, familiesOf, x);

  for (const id of visible) {
    if (!x.has(id)) x.set(id, 0);
  }

  let minX = Infinity;
  let maxX = -Infinity;
  for (const id of visible) {
    const value = x.get(id) ?? 0;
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

function buildGroups(
  visible: Set<string>,
  byId: Map<string, Person>,
  home: Map<string, string>,
  childrenOfFamily: Map<string, string[]>,
  familiesOf: Map<string, FamilyUnit[]>,
) {
  const groups = new Map<string, Group>();
  const placed = new Set<string>();
  for (const [familyId, children] of childrenOfFamily) {
    const blood = children
      .filter((id) => home.get(id) === familyId && visible.has(id))
      .map((id) => byId.get(id)!)
      .sort(byBirth)
      .map((person) => person.id);
    if (!blood.length) continue;
    const group: Group = { id: familyId, blood, row: [], generation: byId.get(blood[0])?.generation ?? 1 };
    groups.set(group.id, group);
    for (const id of blood) placed.add(id);
  }

  const bloodIds = new Set(placed);
  const attached = new Set(bloodIds);
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of visible) {
      if (attached.has(id)) continue;
      if ((familiesOf.get(id) ?? []).some((unit) => unit.partners.some((partner) => partner !== id && attached.has(partner)))) {
        attached.add(id);
        grew = true;
      }
    }
  }
  const leftovers = [...visible].filter((id) => !attached.has(id));
  const leftoverSet = new Set(leftovers);
  const used = new Set<string>();
  for (const id of leftovers) {
    if (used.has(id)) continue;
    const blood = [id];
    used.add(id);
    for (let index = 0; index < blood.length; index += 1) {
      for (const unit of familiesOf.get(blood[index]) ?? []) {
        for (const partner of unit.partners) {
          if (!leftoverSet.has(partner) || used.has(partner) || bloodIds.has(partner)) continue;
          blood.push(partner);
          used.add(partner);
        }
      }
    }
    const ordered = orderRoot(blood, byId, familiesOf);
    const group: Group = {
      id: `root-${ordered[0]}`,
      blood: ordered,
      row: [],
      generation: byId.get(ordered[0])?.generation ?? 1,
    };
    groups.set(group.id, group);
    for (const member of ordered) placed.add(member);
  }

  const bloodIdsAll = new Set<string>();
  for (const group of groups.values()) for (const id of group.blood) bloodIdsAll.add(id);
  const claimed = new Set(bloodIdsAll);
  for (const group of groups.values()) group.row = attachSpouses(group.blood, familiesOf, byId, bloodIdsAll, claimed);
  return groups;
}

function orderRoot(ids: string[], byId: Map<string, Person>, familiesOf: Map<string, FamilyUnit[]>) {
  if (ids.length <= 2) return orderCouple(ids, byId);
  const anchor = ids.find((id) => (familiesOf.get(id) ?? []).some((unit) => unit.partners.some((partner) => partner !== id && ids.includes(partner)))) ?? ids[0];
  const spouses = ids.filter((id) => id !== anchor).sort((a, b) => marriageOrder(byId.get(anchor), a) - marriageOrder(byId.get(anchor), b) || a.localeCompare(b));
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

function attachSpouses(
  blood: string[],
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  bloodIds: Set<string>,
  claimed: Set<string>,
) {
  const row: string[] = [];
  const attachBeside = (personId: string) => {
    const spouses = [...(familiesOf.get(personId) ?? [])]
      .flatMap((unit) => unit.partners.filter((id) => id !== personId))
      .filter((id) => !bloodIds.has(id) && !claimed.has(id))
      .sort((a, b) => marriageOrder(byId.get(personId), a) - marriageOrder(byId.get(personId), b) || a.localeCompare(b));
    return spouses;
  };
  for (const sibling of blood) {
    const spouses = attachBeside(sibling);
    if (spouses.length === 1) {
      const spouse = spouses[0];
      const siblingIndex = blood.indexOf(sibling);
      const spouseOnLeft = siblingIndex === 0 && (siblingIndex === blood.length - 1
        ? byId.get(spouse)?.sex === "M" && byId.get(sibling)?.sex !== "M"
        : false);
      if (spouseOnLeft) row.push(spouse, sibling);
      else row.push(sibling, spouse);
    } else if (spouses.length > 1) {
      row.push(spouses[0], sibling, ...spouses.slice(1));
    } else {
      row.push(sibling);
    }
    for (const spouse of spouses) claimed.add(spouse);
  }
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...row]) {
      const spouses = attachBeside(id);
      for (const spouse of spouses) {
        const index = row.indexOf(id);
        const leftTaken = index > 0 && married(familiesOf, id, row[index - 1]);
        row.splice(leftTaken ? index + 1 : index, 0, spouse);
        claimed.add(spouse);
        grew = true;
      }
    }
  }
  return row;
}

function groupOfPerson(groups: Map<string, Group>) {
  const groupOf = new Map<string, string>();
  for (const group of groups.values()) {
    for (const id of group.blood) groupOf.set(id, group.id);
    for (const id of group.row) groupOf.set(id, group.id);
  }
  return groupOf;
}

function buildClusters(groups: Map<string, Group>, familiesOf: Map<string, FamilyUnit[]>, byId: Map<string, Person>) {
  const groupOf = groupOfPerson(groups);
  const parent = new Map<string, string>();
  for (const id of groups.keys()) parent.set(id, id);
  const find = (id: string): string => {
    const current = parent.get(id) ?? id;
    if (current === id) return id;
    const root = find(current);
    parent.set(id, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const left = find(a);
    const right = find(b);
    if (left !== right) parent.set(right, left);
  };

  for (const group of groups.values()) {
    for (const id of group.blood) {
      for (const unit of familiesOf.get(id) ?? []) {
        const partner = unit.partners.find((other) => other !== id);
        if (!partner) continue;
        const otherGroup = groupOf.get(partner);
        if (otherGroup && otherGroup !== group.id && groups.get(otherGroup)?.generation === group.generation) union(group.id, otherGroup);
      }
    }
  }

  const byParent = new Map<string, string[]>();
  for (const group of groups.values()) {
    const parents = new Set<string>();
    for (const id of group.blood) {
      for (const parentId of byId.get(id)?.parentIds ?? []) {
        if (groupOf.has(parentId)) parents.add(parentId);
      }
    }
    for (const parentId of parents) {
      const list = byParent.get(parentId) ?? [];
      list.push(group.id);
      byParent.set(parentId, list);
    }
  }
  for (const groupIds of byParent.values()) {
    for (let index = 1; index < groupIds.length; index += 1) union(groupIds[0], groupIds[index]);
  }

  return clustersFromParents(groups, parent, find);
}

function clustersFromParents(groups: Map<string, Group>, parent: Map<string, string>, find: (id: string) => string) {
  const buckets = new Map<string, string[]>();
  for (const id of groups.keys()) {
    const root = find(id);
    const list = buckets.get(root) ?? [];
    list.push(id);
    buckets.set(root, list);
  }
  const clusters = new Map<string, Cluster>();
  for (const [root, groupIds] of buckets) {
    clusters.set(root, {
      id: root,
      groupIds,
      row: [],
      generation: groups.get(groupIds[0])?.generation ?? 1,
      childIds: [],
      rowWidth: 0,
      width: 0,
      left: 0,
    });
  }
  void parent;
  return clusters;
}

function clusterIndex(clusters: Map<string, Cluster>) {
  const clusterOfGroup = new Map<string, string>();
  for (const cluster of clusters.values()) {
    for (const groupId of cluster.groupIds) clusterOfGroup.set(groupId, cluster.id);
  }
  return clusterOfGroup;
}

function linkChildren(clusters: Map<string, Cluster>, groups: Map<string, Group>, byId: Map<string, Person>) {
  const clusterOfGroup = clusterIndex(clusters);
  const clusterOfPerson = new Map<string, string>();
  for (const group of groups.values()) {
    const clusterId = clusterOfGroup.get(group.id);
    if (!clusterId) continue;
    for (const id of group.blood) clusterOfPerson.set(id, clusterId);
    for (const id of group.row) clusterOfPerson.set(id, clusterId);
  }
  for (const cluster of clusters.values()) cluster.childIds = [];
  for (const child of clusters.values()) {
    const parentClusters = new Set<string>();
    for (const groupId of child.groupIds) {
      for (const id of groups.get(groupId)?.blood ?? []) {
        for (const parentId of byId.get(id)?.parentIds ?? []) {
          const parentCluster = clusterOfPerson.get(parentId);
          if (parentCluster && parentCluster !== child.id) parentClusters.add(parentCluster);
        }
      }
    }
    for (const parentCluster of parentClusters) {
      const parent = clusters.get(parentCluster);
      if (parent && !parent.childIds.includes(child.id)) parent.childIds.push(child.id);
    }
  }
}

function mergeParentClusters(clusters: Map<string, Cluster>, groups: Map<string, Group>, byId: Map<string, Person>) {
  let current = clusters;
  for (let pass = 0; pass < 12; pass += 1) {
    linkChildren(current, groups, byId);
    const parent = new Map<string, string>();
    for (const cluster of current.values()) parent.set(cluster.id, cluster.id);
    const find = (id: string): string => {
      const next = parent.get(id) ?? id;
      if (next === id) return id;
      const root = find(next);
      parent.set(id, root);
      return root;
    };
    let changed = false;
    const clusterOfPerson = personClusterMap(current, groups);
    for (const child of current.values()) {
      const parents = new Set<string>();
      for (const groupId of child.groupIds) {
        for (const id of groups.get(groupId)?.blood ?? []) {
          for (const parentId of byId.get(id)?.parentIds ?? []) {
            const parentCluster = clusterOfPerson.get(parentId);
            if (parentCluster) parents.add(parentCluster);
          }
        }
      }
      const list = [...parents];
      for (let index = 1; index < list.length; index += 1) {
        if (find(list[0]) !== find(list[index]) && current.get(list[0])?.generation === current.get(list[index])?.generation) {
          parent.set(find(list[index]), find(list[0]));
          changed = true;
        }
      }
    }
    if (!changed) return current;
    const buckets = new Map<string, Cluster[]>();
    for (const cluster of current.values()) {
      const root = find(cluster.id);
      const list = buckets.get(root) ?? [];
      list.push(cluster);
      buckets.set(root, list);
    }
    const merged = new Map<string, Cluster>();
    for (const [root, parts] of buckets) {
      const groupIds = parts.flatMap((part) => part.groupIds);
      merged.set(root, {
        id: root,
        groupIds,
        row: [],
        generation: parts[0].generation,
        childIds: [],
        rowWidth: 0,
        width: 0,
        left: 0,
      });
    }
    current = merged;
  }
  return current;
}

function personClusterMap(clusters: Map<string, Cluster>, groups: Map<string, Group>) {
  const clusterOfGroup = clusterIndex(clusters);
  const clusterOfPerson = new Map<string, string>();
  for (const group of groups.values()) {
    const clusterId = clusterOfGroup.get(group.id);
    if (!clusterId) continue;
    for (const id of group.blood) clusterOfPerson.set(id, clusterId);
    for (const id of group.row) clusterOfPerson.set(id, clusterId);
  }
  return clusterOfPerson;
}

function orderGroupIds(
  groupIds: string[],
  groups: Map<string, Group>,
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  groupOf: Map<string, string>,
  x: Map<string, number>,
) {
  if (groupIds.length <= 1) return [...groupIds];
  const neighbors = new Map<string, Set<string>>();
  for (const id of groupIds) neighbors.set(id, new Set());
  for (const groupId of groupIds) {
    const group = groups.get(groupId);
    if (!group) continue;
    for (const id of group.blood) {
      for (const unit of familiesOf.get(id) ?? []) {
        for (const partner of unit.partners) {
          const other = groupOf.get(partner);
          if (other && other !== groupId && neighbors.has(other)) neighbors.get(groupId)!.add(other);
        }
      }
      for (const parentId of byId.get(id)?.parentIds ?? []) {
        for (const otherId of groupIds) {
          if (otherId === groupId) continue;
          const other = groups.get(otherId);
          if (other?.blood.some((childId) => byId.get(childId)?.parentIds.includes(parentId))) neighbors.get(groupId)!.add(otherId);
        }
      }
    }
  }
  const anchor = (groupId: string) => {
    const group = groups.get(groupId);
    const parentXs = (group?.blood ?? []).flatMap((id) => (byId.get(id)?.parentIds ?? []).map((parentId) => x.get(parentId)).filter((value): value is number => value != null));
    if (parentXs.length) return parentXs.reduce((sum, value) => sum + value, 0) / parentXs.length;
    const years = (group?.blood ?? []).map((id) => byId.get(id)?.birthYear ?? 9999);
    return Math.min(...years, 9999);
  };
  const remaining = new Set(groupIds);
  const start = [...remaining].sort((a, b) => anchor(a) - anchor(b) || a.localeCompare(b))[0];
  const ordered = [start];
  remaining.delete(start);
  while (remaining.size) {
    const current = ordered[ordered.length - 1];
    const next = [...(neighbors.get(current) ?? [])]
      .filter((id) => remaining.has(id))
      .sort((a, b) => anchor(a) - anchor(b) || a.localeCompare(b))[0];
    const pick = next ?? [...remaining].sort((a, b) => anchor(a) - anchor(b) || a.localeCompare(b))[0];
    ordered.push(pick);
    remaining.delete(pick);
  }
  return repairMarriageOrder(ordered, groups, familiesOf, groupOf, byId);
}

function repairMarriageOrder(
  ordered: string[],
  groups: Map<string, Group>,
  familiesOf: Map<string, FamilyUnit[]>,
  groupOf: Map<string, string>,
  byId: Map<string, Person>,
) {
  const next = [...ordered];
  const sharesParent = (leftId: string, rightId: string) => {
    const left = groups.get(leftId);
    const right = groups.get(rightId);
    if (!left || !right) return false;
    return left.blood.some((id) => (byId.get(id)?.parentIds ?? []).some((parentId) => right.blood.some((childId) => byId.get(childId)?.parentIds.includes(parentId))));
  };
  const bringBeside = (hostId: string, otherId: string) => {
    const otherIndex = next.indexOf(otherId);
    const hostIndex = next.indexOf(hostId);
    if (otherIndex < 0 || hostIndex < 0 || Math.abs(otherIndex - hostIndex) === 1) return;
    next.splice(otherIndex, 1);
    const insertAt = next.indexOf(hostId);
    const leftHalf = insertAt > 0 && sharesParent(hostId, next[insertAt - 1]);
    const rightHalf = insertAt < next.length - 1 && sharesParent(hostId, next[insertAt + 1]);
    const placeLeft = leftHalf && !rightHalf ? false : rightHalf && !leftHalf ? true : otherIndex < hostIndex;
    next.splice(placeLeft ? insertAt : insertAt + 1, 0, otherId);
  };
  for (let pass = 0; pass < next.length; pass += 1) {
    for (const groupId of [...next]) {
      const group = groups.get(groupId);
      if (!group) continue;
      for (const id of group.blood) {
        for (const parentId of byId.get(id)?.parentIds ?? []) {
          for (const otherId of next) {
            if (otherId === groupId) continue;
            const other = groups.get(otherId);
            if (other?.blood.some((childId) => byId.get(childId)?.parentIds.includes(parentId))) bringBeside(groupId, otherId);
          }
        }
      }
    }
  }
  for (let pass = 0; pass < next.length; pass += 1) {
    for (const groupId of [...next]) {
      const group = groups.get(groupId);
      if (!group) continue;
      for (const id of group.blood) {
        for (const unit of familiesOf.get(id) ?? []) {
          const partner = unit.partners.find((other) => other !== id);
          const otherGroup = partner ? groupOf.get(partner) : null;
          if (otherGroup && otherGroup !== groupId && next.includes(otherGroup)) bringBeside(groupId, otherGroup);
        }
      }
    }
  }
  for (const groupId of [...next]) {
    const group = groups.get(groupId);
    if (!group) continue;
    const hostIndex = next.indexOf(groupId);
    const marriedNeighbor = [next[hostIndex - 1], next[hostIndex + 1]].find((otherId) => {
      const other = otherId ? groups.get(otherId) : null;
      return other && group.blood.some((id) => (familiesOf.get(id) ?? []).some((unit) => unit.partners.some((partner) => other.blood.includes(partner) || other.row.includes(partner))));
    });
    for (const id of group.blood) {
      for (const parentId of byId.get(id)?.parentIds ?? []) {
        for (const otherId of [...next]) {
          if (otherId === groupId || otherId === marriedNeighbor) continue;
          const other = groups.get(otherId);
          if (!other?.blood.some((childId) => byId.get(childId)?.parentIds.includes(parentId))) continue;
          if (Math.abs(next.indexOf(otherId) - next.indexOf(groupId)) === 1) continue;
          next.splice(next.indexOf(otherId), 1);
          const insertAt = next.indexOf(groupId);
          const marriedIndex = marriedNeighbor ? next.indexOf(marriedNeighbor) : -1;
          next.splice(marriedIndex > insertAt ? insertAt : insertAt + 1, 0, otherId);
        }
      }
    }
  }
  for (let pass = 0; pass < next.length; pass += 1) {
    for (const groupId of [...next]) {
      const group = groups.get(groupId);
      if (!group) continue;
      for (const id of group.blood) {
        for (const unit of familiesOf.get(id) ?? []) {
          const partner = unit.partners.find((other) => other !== id);
          const otherGroup = partner ? groupOf.get(partner) : null;
          if (otherGroup && otherGroup !== groupId && next.includes(otherGroup)) bringBeside(groupId, otherGroup);
        }
      }
    }
  }
  for (const groupId of [...next]) {
    const group = groups.get(groupId);
    if (!group) continue;
    const hostIndex = next.indexOf(groupId);
    const marriedTo = (otherId: string | undefined) => {
      const other = otherId ? groups.get(otherId) : null;
      return Boolean(other && group.blood.some((id) => (familiesOf.get(id) ?? []).some((unit) => unit.partners.some((partner) => other.blood.includes(partner) || other.row.includes(partner)))));
    };
    const leftMarried = marriedTo(next[hostIndex - 1]);
    const rightMarried = marriedTo(next[hostIndex + 1]);
    for (const id of group.blood) {
      for (const parentId of byId.get(id)?.parentIds ?? []) {
        for (const otherId of [...next]) {
          if (otherId === groupId) continue;
          const other = groups.get(otherId);
          if (!other?.blood.some((childId) => byId.get(childId)?.parentIds.includes(parentId))) continue;
          if (Math.abs(next.indexOf(otherId) - next.indexOf(groupId)) === 1) continue;
          next.splice(next.indexOf(otherId), 1);
          const insertAt = next.indexOf(groupId);
          if (leftMarried && rightMarried) next.splice(Math.max(0, insertAt - 1), 0, otherId);
          else {
            const placeLeft = rightMarried && !leftMarried ? true : leftMarried && !rightMarried ? false : true;
            next.splice(placeLeft ? insertAt : insertAt + 1, 0, otherId);
          }
        }
      }
    }
  }
  for (const groupId of [...next]) {
    const group = groups.get(groupId);
    if (!group) continue;
    for (const id of group.row) {
      for (const childId of byId.get(id)?.childIds ?? []) {
        for (const spouseId of byId.get(childId)?.spouseIds ?? []) {
          for (const parentId of byId.get(spouseId)?.parentIds ?? []) {
            const otherGroup = groupOf.get(parentId);
            if (otherGroup && otherGroup !== groupId && next.includes(otherGroup)) bringBeside(groupId, otherGroup);
          }
        }
      }
    }
  }
  for (let pass = 0; pass < next.length; pass += 1) {
    for (const groupId of [...next]) {
      const group = groups.get(groupId);
      if (!group) continue;
      for (const id of group.blood) {
        for (const unit of familiesOf.get(id) ?? []) {
          const partner = unit.partners.find((other) => other !== id);
          const otherGroup = partner ? groupOf.get(partner) : null;
          if (otherGroup && otherGroup !== groupId && next.includes(otherGroup)) bringBeside(groupId, otherGroup);
        }
      }
    }
  }
  for (const groupId of [...next]) {
    const group = groups.get(groupId);
    if (!group) continue;
    for (const otherId of [...next]) {
      if (otherId === groupId || !sharesParent(groupId, otherId)) continue;
      if (Math.abs(next.indexOf(otherId) - next.indexOf(groupId)) === 1) continue;
      next.splice(next.indexOf(otherId), 1);
      const insertAt = next.indexOf(groupId);
      const marriedNeighbor = (neighborId: string | undefined) => {
        const neighbor = neighborId ? groups.get(neighborId) : null;
        const host = groups.get(groupId);
        return Boolean(neighbor && host?.blood.some((id) => (familiesOf.get(id) ?? []).some((unit) => unit.partners.some((partner) => neighbor.blood.includes(partner) || neighbor.row.includes(partner)))));
      };
      const leftMarried = marriedNeighbor(next[insertAt - 1]);
      const rightMarried = marriedNeighbor(next[insertAt + 1]);
      if (leftMarried && rightMarried) next.splice(Math.max(0, insertAt - 1), 0, otherId);
      else next.splice(rightMarried && !leftMarried ? insertAt : insertAt + 1, 0, otherId);
    }
  }
  for (let pass = 0; pass < next.length; pass += 1) {
    for (const groupId of [...next]) {
      const group = groups.get(groupId);
      if (!group) continue;
      for (const id of group.blood) {
        for (const unit of familiesOf.get(id) ?? []) {
          const partner = unit.partners.find((other) => other !== id);
          const otherGroup = partner ? groupOf.get(partner) : null;
          if (otherGroup && otherGroup !== groupId && next.includes(otherGroup)) bringBeside(groupId, otherGroup);
        }
      }
    }
  }
  return next;
}

function orientGroup(
  group: Group,
  previous: Group | null,
  next: Group | null,
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  home: Map<string, string>,
) {
  const partnerIn = (personId: string, other: Group | null) => {
    if (!other) return null;
    for (const unit of familiesOf.get(personId) ?? []) {
      const partner = unit.partners.find((id) => id !== personId && (other.blood.includes(id) || other.row.includes(id)));
      if (partner) return partner;
    }
    return null;
  };
  const leftMarried = group.blood.filter((id) => partnerIn(id, previous));
  const rightMarried = group.blood.filter((id) => partnerIn(id, next) && !leftMarried.includes(id));
  const middle = group.blood.filter((id) => !leftMarried.includes(id) && !rightMarried.includes(id));
  const blood = [...leftMarried, ...middle, ...rightMarried];
  const row: string[] = [];
  blood.forEach((sibling) => {
    const companions = householdSlice(group.row, sibling, familiesOf, group.blood).filter((id) => id !== sibling);
    const siblingIndex = group.row.indexOf(sibling);
    const facesLeft = Boolean(partnerIn(sibling, previous));
    const facesRight = Boolean(partnerIn(sibling, next));
    let leftCompanions = companions.filter((id) => group.row.indexOf(id) < siblingIndex);
    let rightCompanions = companions.filter((id) => group.row.indexOf(id) >= siblingIndex);
    if (facesLeft && !facesRight) {
      rightCompanions = [...leftCompanions, ...rightCompanions];
      leftCompanions = [];
    } else if (facesRight && !facesLeft) {
      leftCompanions = [...leftCompanions, ...rightCompanions];
      rightCompanions = [];
    }
    row.push(...leftCompanions, sibling, ...rightCompanions);
  });
  const placed = new Set(row);
  for (const id of group.row) if (!placed.has(id)) row.push(id);
  void home;
  return row;
}

function householdSlice(row: string[], personId: string, familiesOf: Map<string, FamilyUnit[]>, blood: string[]) {
  const index = row.indexOf(personId);
  if (index < 0) return [personId];
  const slice = [personId];
  const take = (ids: string[], intoStart: boolean) => {
    const pending = [...ids];
    let grew = true;
    while (grew) {
      grew = false;
      for (let cursor = 0; cursor < pending.length; cursor += 1) {
        const id = pending[cursor];
        if (!slice.some((member) => married(familiesOf, member, id))) continue;
        if (intoStart) slice.unshift(id);
        else slice.push(id);
        pending.splice(cursor, 1);
        grew = true;
        break;
      }
    }
  };
  const left: string[] = [];
  for (let cursor = index - 1; cursor >= 0 && !blood.includes(row[cursor]); cursor -= 1) left.unshift(row[cursor]);
  const right: string[] = [];
  for (let cursor = index + 1; cursor < row.length && !blood.includes(row[cursor]); cursor += 1) right.push(row[cursor]);
  take(left, true);
  take(right, false);
  return slice;
}

function packedWidth(members: string[], familiesOf: Map<string, FamilyUnit[]>) {
  if (!members.length) return 0;
  let width = NODE_W;
  for (let index = 1; index < members.length; index += 1) {
    width += gapBetween(members[index - 1], members[index], familiesOf) + NODE_W;
  }
  return width;
}

function gapBetween(left: string, right: string, familiesOf: Map<string, FamilyUnit[]>) {
  return married(familiesOf, left, right) ? COUPLE_GAP : SIB_GAP;
}

function chainKey(chain: string[]) {
  return [...chain].sort().join("|");
}

function parentChainFor(
  child: string[],
  parents: string[][],
  groups: Map<string, Group>,
  byId: Map<string, Person>,
) {
  let best: string[] | null = null;
  let bestCount = 0;
  for (const parent of parents) {
    const members = new Set(parent.flatMap((groupId) => groups.get(groupId)?.row ?? []));
    let count = 0;
    for (const groupId of child) {
      for (const id of groups.get(groupId)?.blood ?? []) {
        for (const parentId of byId.get(id)?.parentIds ?? []) {
          if (members.has(parentId)) count += 1;
        }
      }
    }
    if (count > bestCount) {
      best = parent;
      bestCount = count;
    }
  }
  return best;
}

function childChainsOf(
  parent: string[],
  children: string[][],
  groups: Map<string, Group>,
  byId: Map<string, Person>,
  childParent: Map<string, string>,
) {
  const key = chainKey(parent);
  return children
    .filter((child) => childParent.get(chainKey(child)) === key)
    .sort((a, b) => parentAnchor(a, parent, groups, byId) - parentAnchor(b, parent, groups, byId) || chainKey(a).localeCompare(chainKey(b)));
}

function parentAnchor(child: string[], parent: string[], groups: Map<string, Group>, byId: Map<string, Person>) {
  const row = parent.flatMap((groupId) => groups.get(groupId)?.row ?? []);
  const indexes: number[] = [];
  for (const groupId of child) {
    for (const id of groups.get(groupId)?.blood ?? []) {
      for (const parentId of byId.get(id)?.parentIds ?? []) {
        const index = row.indexOf(parentId);
        if (index >= 0) indexes.push(index);
      }
    }
  }
  return indexes.length ? Math.min(...indexes) : row.length;
}

function childParentMid(
  child: string[],
  parent: string[],
  groups: Map<string, Group>,
  byId: Map<string, Person>,
  x: Map<string, number>,
) {
  const members = new Set(parent.flatMap((groupId) => groups.get(groupId)?.row ?? []));
  const xs: number[] = [];
  for (const groupId of child) {
    for (const id of groups.get(groupId)?.blood ?? []) {
      for (const parentId of byId.get(id)?.parentIds ?? []) {
        if (!members.has(parentId)) continue;
        const value = x.get(parentId);
        if (value != null) xs.push(value);
      }
    }
  }
  if (!xs.length) return null;
  return xs.reduce((sum, value) => sum + value, 0) / xs.length;
}

function placeGenerations(
  clusters: Map<string, Cluster>,
  groups: Map<string, Group>,
  generations: number[],
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  home: Map<string, string>,
  x: Map<string, number>,
) {
  const chainsByGen = new Map<number, string[][]>();
  for (const generation of generations) {
    const rowGroups = [...groups.values()].filter((group) => group.generation === generation && group.row.length);
    const chains = placementChains(rowGroups, groups, familiesOf);
    for (const chain of chains) orderChain(chain, groups, familiesOf, byId, home, x);
    chainsByGen.set(generation, chains);
  }
  for (const generation of generations) {
    for (const chain of chainsByGen.get(generation) ?? []) orderChain(chain, groups, familiesOf, byId, home, x);
  }

  const childParent = new Map<string, string>();
  const youngest = Math.min(...generations);
  for (const generation of generations) {
    if (generation === youngest) continue;
    const parents = chainsByGen.get(generation) ?? [];
    const children = chainsByGen.get(generation - 1) ?? [];
    for (const child of children) {
      const parent = parentChainFor(child, parents, groups, byId);
      if (parent) childParent.set(chainKey(child), chainKey(parent));
    }
  }

  const subtree = new Map<string, number>();
  const measure = (chain: string[], generation: number): number => {
    const key = chainKey(chain);
    const cached = subtree.get(key);
    if (cached != null) return cached;
    const rowWidth = chainWidth(chain, groups, familiesOf);
    const kids = childChainsOf(chain, chainsByGen.get(generation - 1) ?? [], groups, byId, childParent);
    const kidsWidth = kids.reduce((sum, child, index) => sum + measure(child, generation - 1) + (index ? GROUP_GAP : 0), 0);
    const width = Math.max(rowWidth, kidsWidth, NODE_W);
    subtree.set(key, width);
    return width;
  };
  for (const generation of generations) {
    for (const chain of chainsByGen.get(generation) ?? []) measure(chain, generation);
  }

  const placed = new Set<string>();
  const placeSubtree = (chain: string[], generation: number, left: number) => {
    const key = chainKey(chain);
    if (placed.has(key)) return;
    placed.add(key);
    orderChain(chain, groups, familiesOf, byId, home, x);
    const width = subtree.get(key) ?? chainWidth(chain, groups, familiesOf);
    const rowWidth = chainWidth(chain, groups, familiesOf);
    placeChain(chain, left + Math.max(0, (width - rowWidth) / 2), groups, familiesOf, x);
    const kids = childChainsOf(chain, chainsByGen.get(generation - 1) ?? [], groups, byId, childParent);
    const items = kids.map((child) => {
      const childWidth = subtree.get(chainKey(child)) ?? 0;
      const ideal = childParentMid(child, chain, groups, byId, x);
      return { child, childWidth, ideal, leftIdeal: ideal == null ? null : ideal - childWidth / 2 };
    });
    items.sort((a, b) => (a.leftIdeal ?? 0) - (b.leftIdeal ?? 0) || chainKey(a.child).localeCompare(chainKey(b.child)));
    let cursor = left;
    for (const item of items) {
      const want = item.leftIdeal ?? cursor;
      const at = Math.max(cursor, want);
      placeSubtree(item.child, generation - 1, at);
      cursor = at + item.childWidth + GROUP_GAP;
    }
  };

  let cursor = 0;
  const roots = generations.flatMap((generation) => (chainsByGen.get(generation) ?? [])
    .filter((chain) => !childParent.has(chainKey(chain)))
    .map((chain) => ({ chain, generation })));
  roots.sort((a, b) => b.generation - a.generation || chainKey(a.chain).localeCompare(chainKey(b.chain)));
  for (const root of roots) {
    placeSubtree(root.chain, root.generation, cursor);
    cursor += (subtree.get(chainKey(root.chain)) ?? 0) + BLOCK_GAP;
  }
  void clusters;
}

function shiftGroupTree(
  group: Group,
  delta: number,
  groups: Map<string, Group>,
  byId: Map<string, Person>,
  x: Map<string, number>,
  seen: Set<string>,
) {
  if (seen.has(group.id) || Math.abs(delta) < 1) return;
  seen.add(group.id);
  shiftGroup(group, delta, x);
  const groupOf = groupOfPerson(groups);
  for (const id of group.blood) {
    for (const childId of byId.get(id)?.childIds ?? []) {
      const childGroup = groups.get(groupOf.get(childId) ?? "");
      if (childGroup) shiftGroupTree(childGroup, delta, groups, byId, x, seen);
    }
  }
}

function householdSpan(
  anchor: string[],
  groups: Map<string, Group>,
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  x: Map<string, number>,
) {
  const groupOf = groupOfPerson(groups);
  const ids = new Set<string>();
  const addGroup = (id: string) => {
    const group = groups.get(groupOf.get(id) ?? "");
    for (const member of group?.row ?? [id]) if (x.has(member)) ids.add(member);
  };
  for (const id of anchor) {
    addGroup(id);
    for (const unit of familiesOf.get(id) ?? []) {
      const spouse = unit.partners.find((partner) => partner !== id);
      if (!spouse || !x.has(spouse)) continue;
      const spouseGroup = groups.get(groupOf.get(spouse) ?? "");
      ids.add(spouse);
      if (spouseGroup) {
        for (const member of householdSlice(spouseGroup.row, spouse, familiesOf, spouseGroup.blood)) {
          if (x.has(member)) ids.add(member);
        }
      }
    }
  }
  const xs = [...ids].map((id) => x.get(id)!);
  void byId;
  return { left: Math.min(...xs), right: Math.max(...xs) };
}

function gatherSplitChildren(
  groups: Map<string, Group>,
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  x: Map<string, number>,
) {
  const groupOf = groupOfPerson(groups);
  for (const person of byId.values()) {
    const kids = person.childIds.filter((id) => x.has(id));
    if (kids.length < 2) continue;
    const xs = kids.map((id) => x.get(id)!).sort((a, b) => a - b);
    if (xs[xs.length - 1] - xs[0] < 900) continue;
    const median = xs[Math.floor(xs.length / 2)];
    const anchor = kids.filter((id) => Math.abs((x.get(id) ?? 0) - median) < 900);
    if (!anchor.length) continue;
    const anchorParents = new Set(anchor.flatMap((id) => byId.get(id)?.parentIds ?? []));
    const span = householdSpan(anchor, groups, familiesOf, byId, x);
    const crossSpouses = anchor.flatMap((id) =>
      (familiesOf.get(id) ?? []).flatMap((unit) => {
        const spouse = unit.partners.find((partner) => partner !== id);
        if (!spouse || !x.has(spouse)) return [];
        const spouseGroup = groups.get(groupOf.get(spouse) ?? "");
        const anchorGroup = groups.get(groupOf.get(id) ?? "");
        if (!spouseGroup || spouseGroup.id === anchorGroup?.id || spouseGroup.blood.length < 2) return [];
        return [spouse];
      }),
    );
    const siblingsOutside = (side: "left" | "right") =>
      crossSpouses.some((spouse) => {
        const group = groups.get(groupOf.get(spouse) ?? "");
        return (group?.blood ?? []).some((sibling) => sibling !== spouse && x.has(sibling) && (side === "left" ? (x.get(sibling) ?? 0) < span.left : (x.get(sibling) ?? 0) > span.right));
      });
    const blockedLeft = siblingsOutside("left");
    const blockedRight = siblingsOutside("right");
    const directCross = crossSpouses.filter((spouse) => byId.get(spouse)?.directLine);
    const directOnRight = directCross.some((spouse) => (x.get(spouse) ?? 0) > median);
    const directOnLeft = directCross.some((spouse) => (x.get(spouse) ?? 0) < median);
    for (const id of kids) {
      if (anchor.includes(id)) continue;
      const otherParents = (byId.get(id)?.parentIds ?? []).filter((parentId) => parentId !== person.id);
      if (!otherParents.length || otherParents.every((parentId) => anchorParents.has(parentId))) continue;
      const group = groups.get(groupOf.get(id) ?? "");
      if (!group) continue;
      const members = group.row.filter((member) => x.has(member));
      if (!members.length) continue;
      const groupLeft = Math.min(...members.map((member) => x.get(member)!));
      const groupRight = Math.max(...members.map((member) => x.get(member)!));
      const width = groupRight - groupLeft;
      const placeLeft = blockedRight && !blockedLeft
        ? true
        : blockedLeft && !blockedRight
          ? false
          : directOnRight && !directOnLeft
            ? true
            : directOnLeft && !directOnRight
              ? false
              : (x.get(id) ?? 0) < median;
      const targetLeft = placeLeft ? span.left - SIB_GAP - NODE_W - width : span.right + SIB_GAP + NODE_W;
      const targetRight = targetLeft + width;
      const moving = new Set(members);
      const blockers = [...x.entries()].filter(([other, value]) => {
        if (moving.has(other) || byId.get(other)?.generation !== group.generation) return false;
        return placeLeft ? value < span.left && value >= targetLeft - NODE_W : value > span.right && value <= targetRight + NODE_W;
      });
      if (blockers.length) {
        const shift = placeLeft
          ? targetLeft - SIB_GAP - NODE_W - Math.max(...blockers.map(([, value]) => value))
          : targetRight + SIB_GAP + NODE_W - Math.min(...blockers.map(([, value]) => value));
        const seen = new Set<string>();
        for (const [blocker] of blockers) shiftPersonTree(blocker, shift, byId, x, seen);
      }
      shiftGroupTree(group, targetLeft - groupLeft, groups, byId, x, new Set());
    }
  }
}

function placementChains(
  rowGroups: Group[],
  groups: Map<string, Group>,
  familiesOf: Map<string, FamilyUnit[]>,
) {
  const parent = new Map<string, string>();
  for (const group of rowGroups) parent.set(group.id, group.id);
  const find = (id: string): string => {
    const next = parent.get(id) ?? id;
    if (next === id) return id;
    const root = find(next);
    parent.set(id, root);
    return root;
  };
  const groupOf = groupOfPerson(groups);
  for (const group of rowGroups) {
    for (const id of group.row) {
      for (const unit of familiesOf.get(id) ?? []) {
        const partner = unit.partners.find((other) => other !== id);
        const otherGroup = partner ? groupOf.get(partner) : null;
        if (otherGroup && otherGroup !== group.id && parent.has(otherGroup)) parent.set(find(otherGroup), find(group.id));
      }
    }
  }
  const chains = new Map<string, string[]>();
  for (const group of rowGroups) {
    const root = find(group.id);
    const list = chains.get(root) ?? [];
    list.push(group.id);
    chains.set(root, list);
  }
  return [...chains.values()];
}

function orderChain(
  chain: string[],
  groups: Map<string, Group>,
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  home: Map<string, string>,
  x: Map<string, number>,
) {
  const groupOf = groupOfPerson(groups);
  const ordered = orderGroupIds(chain, groups, familiesOf, byId, groupOf, x);
  chain.splice(0, chain.length, ...ordered);
  for (let index = 0; index < chain.length; index += 1) {
    const group = groups.get(chain[index]);
    if (!group) continue;
    const previous = index > 0 ? groups.get(chain[index - 1]) ?? null : null;
    const next = index < chain.length - 1 ? groups.get(chain[index + 1]) ?? null : null;
    group.row = orientGroup(group, previous, next, familiesOf, byId, home);
  }
}

function chainWidth(chain: string[], groups: Map<string, Group>, familiesOf: Map<string, FamilyUnit[]>) {
  let width = 0;
  chain.forEach((groupId, index) => {
    const group = groups.get(groupId);
    if (!group?.row.length) return;
    if (index) {
      const prev = groups.get(chain[index - 1]);
      const left = prev?.row[prev.row.length - 1];
      const right = group.row[0];
      width += left && right && married(familiesOf, left, right) ? COUPLE_GAP : GROUP_GAP;
    }
    width += packedWidth(group.row, familiesOf);
  });
  return width;
}

function placeChain(
  chain: string[],
  left: number,
  groups: Map<string, Group>,
  familiesOf: Map<string, FamilyUnit[]>,
  x: Map<string, number>,
) {
  let cursor = left;
  chain.forEach((groupId, index) => {
    const group = groups.get(groupId);
    if (!group?.row.length) return;
    if (index) {
      const prev = groups.get(chain[index - 1]);
      const edgeLeft = prev?.row[prev.row.length - 1];
      const edgeRight = group.row[0];
      cursor += edgeLeft && edgeRight && married(familiesOf, edgeLeft, edgeRight) ? COUPLE_GAP : GROUP_GAP;
    }
    placeMembers(group.row, cursor, familiesOf, x);
    cursor += packedWidth(group.row, familiesOf);
  });
}

function placeMembers(members: string[], left: number, familiesOf: Map<string, FamilyUnit[]>, x: Map<string, number>) {
  let cursor = left;
  members.forEach((id, index) => {
    if (index > 0) cursor += gapBetween(members[index - 1], id, familiesOf) + NODE_W;
    x.set(id, cursor + NODE_W / 2);
  });
}

function seatNearbySpouses(
  groups: Map<string, Group>,
  generations: number[],
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  x: Map<string, number>,
) {
  const groupOf = groupOfPerson(groups);
  const siblingCount = (id: string) => groups.get(groupOf.get(id) ?? "")?.blood.length ?? 1;
  for (const generation of generations) {
    const seen = new Set<string>();
    const couples: { mover: string; keeper: string }[] = [];
    for (const group of groups.values()) {
      if (group.generation !== generation) continue;
      for (const id of group.row) {
        for (const unit of familiesOf.get(id) ?? []) {
          const spouse = unit.partners.find((partner) => partner !== id);
          if (!spouse || !x.has(id) || !x.has(spouse) || seen.has(unit.id)) continue;
          seen.add(unit.id);
          const gap = Math.abs((x.get(id) ?? 0) - (x.get(spouse) ?? 0));
          if (gap <= NODE_W + COUPLE_GAP + 1 || gap > 1200) continue;
          const mover = siblingCount(id) < siblingCount(spouse) ? id : spouse;
          const keeper = mover === id ? spouse : id;
          couples.push({ mover, keeper });
        }
      }
    }
    couples.sort((a, b) => (x.get(a.keeper) ?? 0) - (x.get(b.keeper) ?? 0));
    for (const { mover, keeper } of couples) {
      const keeperX = x.get(keeper) ?? 0;
      const moverX = x.get(mover) ?? 0;
      if (Math.abs(moverX - keeperX) <= NODE_W + COUPLE_GAP + 1) continue;
      const preferLeft = moverX < keeperX;
      const sideOccupied = (side: number) =>
        [...x.entries()].some(([other, value]) => other !== mover && other !== keeper && byId.get(other)?.generation === generation && Math.sign(value - keeperX) === side && Math.abs(value - keeperX) < NODE_W + COUPLE_GAP + 2 && married(familiesOf, keeper, other));
      const side = preferLeft && !sideOccupied(-1) ? -1 : !preferLeft && !sideOccupied(1) ? 1 : sideOccupied(-1) ? 1 : -1;
      const target = keeperX + side * 1;
      shiftPersonTree(mover, target - moverX, byId, x, new Set());
    }
  }
}

function shiftPersonTree(id: string, delta: number, byId: Map<string, Person>, x: Map<string, number>, seen: Set<string>) {
  if (seen.has(id) || Math.abs(delta) < 1) return;
  seen.add(id);
  const current = x.get(id);
  if (current != null) x.set(id, current + delta);
  for (const childId of byId.get(id)?.childIds ?? []) {
    if (x.has(childId)) shiftPersonTree(childId, delta, byId, x, seen);
  }
}

function seatLoneAncestors(
  groups: Map<string, Group>,
  byId: Map<string, Person>,
  x: Map<string, number>,
) {
  const groupOf = groupOfPerson(groups);
  for (const person of byId.values()) {
    if (!x.has(person.id) || person.generation < 6) continue;
    if (person.parentIds.length || person.spouseIds.length) continue;
    const kids = person.childIds.filter((id) => x.has(id));
    if (kids.length !== 1) continue;
    const childId = kids[0];
    const childX = x.get(childId);
    const parentX = x.get(person.id);
    if (childX == null || parentX == null || Math.abs(parentX - childX) <= 700) continue;
    const otherXs = (byId.get(childId)?.parentIds ?? [])
      .filter((id) => id !== person.id && x.has(id))
      .map((id) => x.get(id)!);
    let target = childX;
    if (otherXs.length) {
      const otherMid = otherXs.reduce((sum, value) => sum + value, 0) / otherXs.length;
      const gap = NODE_W + COUPLE_GAP;
      target = childX <= otherMid ? Math.min(...otherXs) - gap : Math.max(...otherXs) + gap;
    }
    const group = groups.get(groupOf.get(person.id) ?? "");
    if (!group) continue;
    shiftGroup(group, target - parentX, x);
  }
}

function shiftGroup(group: Group, delta: number, x: Map<string, number>) {
  if (Math.abs(delta) < 1) return;
  for (const id of group.row) {
    const current = x.get(id);
    if (current != null) x.set(id, current + delta);
  }
}

function separatePeople(
  groups: Map<string, Group>,
  generations: number[],
  familiesOf: Map<string, FamilyUnit[]>,
  x: Map<string, number>,
) {
  for (const generation of generations) {
    const people = [...groups.values()]
      .filter((group) => group.generation === generation)
      .flatMap((group) => group.row)
      .filter((id) => x.has(id))
      .sort((a, b) => (x.get(a) ?? 0) - (x.get(b) ?? 0));
    for (let index = 1; index < people.length; index += 1) {
      const prev = people[index - 1];
      const id = people[index];
      const gap = gapBetween(prev, id, familiesOf);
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

function generationRow(generation: number, byId: Map<string, Person>, x: Map<string, number>) {
  return [...x.keys()]
    .filter((id) => byId.get(id)?.generation === generation)
    .sort((left, right) => (x.get(left) ?? 0) - (x.get(right) ?? 0) || left.localeCompare(right));
}

function relatedOnRow(left: Person, right: Person) {
  if (left.spouseIds.includes(right.id) || right.spouseIds.includes(left.id)) return true;
  if (left.siblingIds.includes(right.id) || right.siblingIds.includes(left.id)) return true;
  return left.parentIds.some((id) => right.parentIds.includes(id));
}

function expandRowGroup(ids: string[], byId: Map<string, Person>, x: Map<string, number>) {
  const generation = byId.get(ids[0] ?? "")?.generation;
  if (generation == null) return [];
  const row = generationRow(generation, byId, x);
  const wanted = new Set(ids.filter((id) => x.has(id)));
  let grew = true;
  while (grew) {
    grew = false;
    for (const id of [...wanted]) {
      const index = row.indexOf(id);
      for (const neighbor of [row[index - 1], row[index + 1]]) {
        if (!neighbor || wanted.has(neighbor)) continue;
        const person = byId.get(id);
        const other = byId.get(neighbor);
        if (!person || !other) continue;
        if (Math.abs((x.get(id) ?? 0) - (x.get(neighbor) ?? 0)) > NODE_W + COUPLE_GAP + 8) continue;
        if (!relatedOnRow(person, other)) continue;
        wanted.add(neighbor);
        grew = true;
      }
    }
  }
  const group = row.filter((id) => wanted.has(id));
  if (!group.length) return [];
  const indexes = group.map((id) => row.indexOf(id));
  if (Math.max(...indexes) - Math.min(...indexes) + 1 !== group.length) return [];
  return group;
}

function shiftNearbySubtree(
  id: string,
  delta: number,
  byId: Map<string, Person>,
  x: Map<string, number>,
  seen: Set<string>,
) {
  if (seen.has(id) || Math.abs(delta) < 0.5 || !x.has(id)) return;
  seen.add(id);
  const before = x.get(id) ?? 0;
  x.set(id, before + delta);
  for (const spouseId of byId.get(id)?.spouseIds ?? []) {
    if (!x.has(spouseId) || seen.has(spouseId)) continue;
    if (Math.abs((x.get(spouseId) ?? 0) - before) <= NODE_W + COUPLE_GAP + 8) {
      shiftNearbySubtree(spouseId, delta, byId, x, seen);
    }
  }
  for (const childId of byId.get(id)?.childIds ?? []) {
    if (x.has(childId)) shiftNearbySubtree(childId, delta, byId, x, seen);
  }
}

function seatLaterSpouses(
  familiesOf: Map<string, FamilyUnit[]>,
  byId: Map<string, Person>,
  x: Map<string, number>,
) {
  const slot = NODE_W + COUPLE_GAP;
  const people = [...byId.values()].filter((person) => x.has(person.id)).sort((left, right) => left.id.localeCompare(right.id));
  for (const person of people) {
    const spouses = (familiesOf.get(person.id) ?? [])
      .flatMap((unit) => unit.partners.filter((id) => id !== person.id && x.has(id)))
      .filter((id, index, list) => list.indexOf(id) === index)
      .sort((left, right) => marriageOrder(person, left) - marriageOrder(person, right) || left.localeCompare(right));
    if (spouses.length < 2) continue;
    spouses.forEach((spouseId, index) => {
      const personX = x.get(person.id) ?? 0;
      const spouseX = x.get(spouseId) ?? 0;
      if (Math.abs(spouseX - personX) <= slot + 2) return;
      if (Math.abs(spouseX - personX) > 1600) return;
      const firstX = x.get(spouses[0]) ?? personX;
      const side = index === 0 ? (spouseX < personX ? -1 : 1) : firstX <= personX ? 1 : -1;
      const target = personX + side * slot;
      const row = generationRow(person.generation, byId, x);
      const blockers = row.filter((id) => {
        if (id === person.id || id === spouseId) return false;
        const value = x.get(id) ?? 0;
        const between = side > 0 ? value > personX + 1 && value < spouseX - 1 : value < personX - 1 && value > spouseX + 1;
        return between || Math.abs(value - target) < NODE_W + 4;
      });
      if (blockers.length) {
        const group = expandRowGroup(blockers, byId, x);
        if (!group.length || group.includes(person.id) || group.includes(spouseId)) return;
        const push = side > 0
          ? target + slot - Math.min(...group.map((id) => x.get(id) ?? 0))
          : target - slot - Math.max(...group.map((id) => x.get(id) ?? 0));
        const seen = new Set<string>([person.id, spouseId]);
        for (const id of group) shiftNearbySubtree(id, push, byId, x, seen);
      }
      shiftNearbySubtree(spouseId, target - (x.get(spouseId) ?? 0), byId, x, new Set([person.id]));
    });
  }
}

function placeBergChildrenUnderParents(
  units: FamilyUnit[],
  byId: Map<string, Person>,
  x: Map<string, number>,
) {
  const unit = units.find((item) => item.id === "F13");
  if (!unit) return;
  const partners = unit.partners.filter((id) => x.has(id));
  const children = unit.children.filter((id) => x.has(id));
  if (partners.length < 2 || !children.length) return;
  if (Math.abs((x.get(partners[0]) ?? 0) - (x.get(partners[1]) ?? 0)) > NODE_W + COUPLE_GAP + 4) return;
  const block = expandRowGroup(children, byId, x);
  if (!block.length || children.some((id) => !block.includes(id))) return;
  const parentMid = partners.reduce((sum, id) => sum + (x.get(id) ?? 0), 0) / partners.length;
  const blockLeft = Math.min(...block.map((id) => x.get(id) ?? 0));
  const blockRight = Math.max(...block.map((id) => x.get(id) ?? 0));
  const delta = parentMid - (blockLeft + blockRight) / 2;
  if (Math.abs(delta) < 16) return;
  const generation = byId.get(block[0])?.generation ?? 1;
  const newLeft = blockLeft + delta;
  const newRight = blockRight + delta;
  const row = generationRow(generation, byId, x);
  const hit = row.filter((id) => {
    if (block.includes(id)) return false;
    const value = x.get(id) ?? 0;
    return value >= newLeft - NODE_W && value <= newRight + NODE_W;
  });
  const occupants = hit.length ? expandRowGroup(hit, byId, x) : [];
  if (hit.length && (!occupants.length || occupants.some((id) => partners.includes(id) || block.includes(id)))) return;
  if (occupants.length) {
    const occLeft = Math.min(...occupants.map((id) => x.get(id) ?? 0));
    const occRight = Math.max(...occupants.map((id) => x.get(id) ?? 0));
    const push = delta > 0
      ? Math.min(0, newLeft - NODE_W - SIB_GAP - occRight)
      : Math.max(0, newRight + NODE_W + SIB_GAP - occLeft);
    const seen = new Set<string>(block);
    for (const id of occupants) shiftNearbySubtree(id, push, byId, x, seen);
  }
  const seen = new Set<string>();
  for (const id of block) shiftNearbySubtree(id, delta, byId, x, seen);
}

function childIsStep(child: Person | undefined, partners: string[]) {
  if (!child) return false;
  return child.parentLinks.some((link) => partners.includes(link.id) && link.type === "step-parent");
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

  const stepGroups = new Map<string, string[]>();
  for (const person of byId.values()) {
    if (!visible.has(person.id) || !x.has(person.id)) continue;
    for (const link of person.parentLinks) {
      if (link.type !== "step-parent" || !visible.has(link.id) || !x.has(link.id)) continue;
      const partnerOfChildFamily = units.some((unit) => unit.partners.includes(link.id) && unit.children.includes(person.id));
      if (partnerOfChildFamily) continue;
      const list = stepGroups.get(link.id) ?? [];
      list.push(person.id);
      stepGroups.set(link.id, list);
    }
  }
  for (const [parentId, childIds] of stepGroups) {
    const parent = byId.get(parentId);
    const parentX = x.get(parentId) ?? 0;
    const parentY = (genY[parent?.generation ?? 1] ?? 1510) + NODE_H / 2 - 4;
    const kids = childIds
      .map((id) => ({ id, x: x.get(id) ?? 0, y: (genY[byId.get(id)?.generation ?? 1] ?? 1510) - NODE_H / 2 + 2 }))
      .sort((left, right) => left.x - right.x);
    const barY = Math.min(...kids.map((child) => child.y)) - 18;
    const left = Math.min(parentX, ...kids.map((child) => child.x));
    const right = Math.max(parentX, ...kids.map((child) => child.x));
    const drops = kids.map((child) => `M ${child.x} ${barY} V ${child.y}`).join(" ");
    links.push({
      key: `step-${parentId}`,
      d: `M ${parentX} ${parentY} V ${barY} M ${left} ${barY} H ${right} ${drops}`,
      kind: "step",
      probable: false,
      label: "step",
      labelX: (parentX + (Math.min(...kids.map((child) => child.x)) + Math.max(...kids.map((child) => child.x))) / 2) / 2,
      labelY: barY - 6,
    });
  }
  return links;
}

export function chartFromPositions(
  people: Person[],
  families: Family[],
  visible: Set<string>,
  x: Map<string, number>,
  genY: Record<number, number>,
) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const units: FamilyUnit[] = [];
  for (const family of families) {
    if (family.onTree === false) continue;
    const partners = partnersOf(family).filter((id) => visible.has(id));
    if (!partners.length) continue;
    units.push({
      id: family.id,
      partners,
      children: family.children.filter((id) => visible.has(id)),
      probable: family.confidence === "Probable",
    });
  }
  let minX = Infinity;
  let maxX = -Infinity;
  for (const id of visible) {
    const value = x.get(id) ?? 0;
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
