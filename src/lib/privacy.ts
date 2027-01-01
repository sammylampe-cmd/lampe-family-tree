import type { FamilyData, Person } from "./types";

export function redactPerson(person: Person): Person {
  const relationship = person.relationship ?? "";
  if (!person.living) {
    return { ...person, relationship };
  }

  const minor = person.generation === 1;
  return {
    ...person,
    surname: person.childNamesOnly ? "" : person.surname,
    birth: null,
    death: null,
    burial: null,
    birthYear: null,
    deathYear: null,
    places: [],
    story: "",
    bio: minor ? "" : person.bio ?? "",
    note: "",
    immigration: "",
    relationship,
    sourceIds: minor ? [] : person.sourceIds,
    sourceRefs: minor ? [] : person.sourceRefs,
  };
}

export function redactFamily(data: FamilyData): FamilyData {
  return {
    ...data,
    people: data.people.map((person) => redactPerson(person)),
  };
}
