import type { FamilyData, FilterId, Person } from "./types";

export type TimelineEvent = {
  id: string;
  year: number;
  endYear?: number;
  kind: "family" | "world";
  title: string;
  detail: string;
  personIds: string[];
  side?: Person["side"];
  directLine?: boolean;
  laviageNathan?: boolean;
};

const WORLD: TimelineEvent[] = [
  { id: "w-kishinev", year: 1903, kind: "world", title: "Kishinev pogrom", detail: "Anti-Jewish violence in Kishinev, Bessarabia.", personIds: [] },
  { id: "w-ellis", year: 1907, kind: "world", title: "Ellis Island peak", detail: "1907 was the peak year of arrivals at Ellis Island.", personIds: [] },
  { id: "w-galveston", year: 1907, endYear: 1914, kind: "world", title: "Galveston Movement", detail: "Jewish immigrants were routed through Galveston from 1907 to 1914.", personIds: [] },
  { id: "w-wwi", year: 1914, endYear: 1918, kind: "world", title: "World War I", detail: "The war ran from 1914 to 1918.", personIds: [] },
  { id: "w-flu", year: 1918, kind: "world", title: "1918 influenza pandemic", detail: "The influenza pandemic spread in 1918.", personIds: [] },
  { id: "w-depression", year: 1929, endYear: 1939, kind: "world", title: "Great Depression", detail: "The Depression began in 1929.", personIds: [] },
  { id: "w-wwii", year: 1939, endYear: 1945, kind: "world", title: "World War II and the Holocaust", detail: "The war ran from 1939 to 1945.", personIds: [] },
  { id: "w-israel", year: 1948, kind: "world", title: "Founding of Israel", detail: "Israel declared independence in 1948.", personIds: [] },
];

function yearOf(value: string | null | undefined) {
  if (!value) return null;
  const match = value.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return match ? Number(match[1]) : null;
}

function matchesFilter(person: Person, filter: FilterId) {
  if (filter === "all") return true;
  if (filter === "direct") return person.directLine;
  if (filter === "laviage") return person.laviageNathan;
  if (filter === "sammy") return person.side === "sammy" || person.side === "both";
  return person.side === "frasier" || person.side === "both";
}

function datedMove(text: string) {
  const sentences = text.split(/(?<=[.!?])\s+/);
  for (const sentence of sentences) {
    const place = sentence.match(/\bmoved to ([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)?)/);
    if (!place) continue;
    const movedAt = sentence.toLowerCase().indexOf("moved to");
    const beforeMove = sentence.slice(0, movedAt);
    const yearBelongsElsewhere = /\b(born|died|birth)\b/i.test(beforeMove);
    const before = yearBelongsElsewhere ? null : sentence.match(/\b(?:in|In) (1[0-9]{3}|20[0-9]{2}),? [^.]{0,40}\bmoved to\b/);
    const after = sentence.match(/\bmoved to\b[^.]{0,40}\bin (1[0-9]{3}|20[0-9]{2})\b/);
    const year = before?.[1] ?? after?.[1];
    if (!year) continue;
    return { place: place[1], year: Number(year) };
  }
  return null;
}

function immigrationYear(text: string) {
  const by = text.match(/\bby (1[0-9]{3}|20[0-9]{2})\b/i);
  if (by) return Number(by[1]);
  const before = text.match(/\bbefore\b[^.]{0,80}\b(1[0-9]{3}|20[0-9]{2})\b/i);
  if (before) return Number(before[1]);
  const bornFrom = text.match(/\bborn in [^.]{0,40} from (1[0-9]{3}|20[0-9]{2})\b/i);
  if (bornFrom) return Number(bornFrom[1]);
  return null;
}

export function buildTimeline(data: FamilyData, filter: FilterId, includeWorld: boolean): TimelineEvent[] {
  const people = new Map(data.people.map((person) => [person.id, person]));
  const events: TimelineEvent[] = [];

  for (const person of data.people) {
    if (person.living || !matchesFilter(person, filter)) continue;
    if (person.birthYear) {
      events.push({
        id: `birth-${person.id}`,
        year: person.birthYear,
        kind: "family",
        title: `${person.displayName} born`,
        detail: person.birth?.place ?? "",
        personIds: [person.id],
        side: person.side,
        directLine: person.directLine,
        laviageNathan: person.laviageNathan,
      });
    }
    if (person.deathYear) {
      events.push({
        id: `death-${person.id}`,
        year: person.deathYear,
        kind: "family",
        title: `${person.displayName} died`,
        detail: person.death?.place ?? "",
        personIds: [person.id],
        side: person.side,
        directLine: person.directLine,
        laviageNathan: person.laviageNathan,
      });
    }
    const arrived = person.immigration ? immigrationYear(person.immigration) : null;
    if (arrived) {
      events.push({
        id: `imm-${person.id}`,
        year: arrived,
        kind: "family",
        title: `${person.displayName}: immigration`,
        detail: person.immigration ?? "",
        personIds: [person.id],
        side: person.side,
        directLine: person.directLine,
        laviageNathan: person.laviageNathan,
      });
    }
    const move = datedMove(`${person.story ?? ""} ${person.bio ?? ""} ${person.immigration ?? ""}`);
    if (move) {
      events.push({
        id: `move-${person.id}`,
        year: move.year,
        kind: "family",
        title: `${person.displayName} moved to ${move.place}`,
        detail: "",
        personIds: [person.id],
        side: person.side,
        directLine: person.directLine,
        laviageNathan: person.laviageNathan,
      });
    }
  }

  for (const family of data.families) {
    const year = yearOf(family.marriage?.date ?? null);
    if (!year) continue;
    const partners = [family.husband, family.wife]
      .map((id) => (id ? people.get(id) : undefined))
      .filter((person): person is Person => Boolean(person));
    if (!partners.length || partners.some((person) => person.living)) continue;
    if (!partners.some((person) => matchesFilter(person, filter))) continue;
    const names = partners.map((person) => person.displayName).join(" and ");
    events.push({
      id: `marriage-${family.id}`,
      year,
      kind: "family",
      title: `${names} married`,
      detail: family.marriage?.place ?? "",
      personIds: partners.map((person) => person.id),
    });
  }

  if (includeWorld) events.push(...WORLD);

  return events.sort((a, b) => a.year - b.year || a.title.localeCompare(b.title));
}
