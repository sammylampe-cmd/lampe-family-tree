import { loadFamily } from "./family-data";
import { redactFamily } from "./privacy";
import type { FamilyData } from "./types";

export function loadStaticFamily(): FamilyData {
  const data = redactFamily(loadFamily());
  return {
    ...data,
    people: data.people.map((person) => ({
      ...person,
      hasPhoto: false,
      photoCredit: null,
    })),
  };
}
