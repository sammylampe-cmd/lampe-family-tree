import tree from "../../data/tree.json";
import { normalizeTree, type RawTree } from "./normalize";
import type { FamilyData, Person } from "./types";

let cached: FamilyData | null = null;

export function loadFamily(): FamilyData {
  if (cached) return cached;
  cached = normalizeTree(tree as RawTree);
  return cached;
}

export function personById(id: string): Person | undefined {
  return loadFamily().people.find((person) => person.id === id);
}
