import type { FamilyData, Person } from "./types";

export function redactPerson(person: Person): Person {
  const relationship = person.relationship ?? "";
  if (!person.living) {
    return { ...person, relationship };
  }

  const displayName =
    person.id === "I1" ? "Brooks David" : person.id === "I2" ? "Lottie" : person.displayName;
  const shortName = person.id === "I1" ? "Brooks David" : person.id === "I2" ? "Lottie" : person.shortName;

  return {
    ...person,
    surname: person.childNamesOnly ? "" : person.surname,
    displayName,
    shortName,
    birth: null,
    death: null,
    burial: null,
    birthYear: null,
    deathYear: null,
    places: [],
    story: "",
    bio: person.bio ?? "",
    note: "",
    immigration: "",
    relationship,
  };
}

export function redactFamily(data: FamilyData): FamilyData {
  return {
    ...data,
    people: data.people.map((person) => redactPerson(person)),
  };
}
