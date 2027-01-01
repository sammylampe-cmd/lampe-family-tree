import type { FamilyData, Person } from "./types";

export type JourneyStop = {
  id: string;
  label: string;
  lat: number;
  lng: number;
  role: "origin" | "via" | "port" | "settled";
};

export type JourneyLeg = {
  from: string;
  to: string;
  uncertain: boolean;
};

export type Journey = {
  id: string;
  line: string;
  title: string;
  peopleIds: string[];
  years: string;
  summary: string;
  stops: JourneyStop[];
  legs: JourneyLeg[];
};

const PLACES: Record<string, { label: string; lat: number; lng: number }> = {
  briceni: { label: "Briceni, Bessarabia", lat: 48.362, lng: 27.078 },
  "russian-empire": { label: "Russian Empire", lat: 53.9, lng: 27.567 },
  poland: { label: "Poland", lat: 52.0, lng: 19.0 },
  galicia: { label: "Galicia, Austria", lat: 49.84, lng: 24.03 },
  austria: { label: "Austria", lat: 48.208, lng: 16.373 },
  manitoba: { label: "Novra, Manitoba", lat: 49.15, lng: -97.94 },
  massachusetts: { label: "Massachusetts", lat: 42.407, lng: -71.382 },
  baltimore: { label: "Baltimore", lat: 39.29, lng: -76.612 },
  denver: { label: "Denver", lat: 39.739, lng: -104.99 },
  galveston: { label: "Galveston", lat: 29.301, lng: -94.798 },
  houston: { label: "Houston", lat: 29.76, lng: -95.37 },
  dallas: { label: "Dallas", lat: 32.777, lng: -96.797 },
};

function stop(id: string, role: JourneyStop["role"]): JourneyStop {
  const place = PLACES[id];
  return { id, label: place.label, lat: place.lat, lng: place.lng, role };
}

function livingSafe(person: Person | undefined) {
  return person && !person.living ? person : undefined;
}

export function buildJourneys(data: FamilyData): Journey[] {
  const people = new Map(data.people.map((person) => [person.id, person]));
  const journeys: Journey[] = [];

  const sibel = livingSafe(people.get("I48"));
  if (sibel?.immigration && /Briceni|Britchany/i.test(sibel.immigration)) {
    journeys.push({
      id: "sibel",
      line: "Sibel",
      title: "Sibel line to Baltimore",
      peopleIds: ["I48", "I72", "I73", "I324", "I420"].filter((id) => people.has(id)),
      years: "Baltimore by 1914",
      summary: sibel.immigration,
      stops: [stop("briceni", "origin"), stop("baltimore", "settled")],
      legs: [{ from: "briceni", to: "baltimore", uncertain: true }],
    });
  }

  const finifter = livingSafe(people.get("I50"));
  if (finifter?.immigration && /Manitoba/i.test(finifter.immigration)) {
    journeys.push({
      id: "finifter",
      line: "Finifter",
      title: "Finifter line by way of Manitoba",
      peopleIds: ["I50", "I51"].filter((id) => people.has(id)),
      years: "Massachusetts by 1920 · Baltimore by 1930",
      summary: finifter.immigration,
      stops: [stop("manitoba", "origin"), stop("massachusetts", "via"), stop("baltimore", "settled")],
      legs: [
        { from: "manitoba", to: "massachusetts", uncertain: true },
        { from: "massachusetts", to: "baltimore", uncertain: false },
      ],
    });
  }

  const harry = livingSafe(people.get("I75"));
  if (harry?.immigration && /Russian Empire|Poland/i.test(harry.immigration)) {
    journeys.push({
      id: "laviage",
      line: "Laviage",
      title: "Laviage line to Galveston",
      peopleIds: ["I75", "I80", "I81"].filter((id) => people.has(id)),
      years: "Children born in Galveston from 1911",
      summary: harry.immigration,
      stops: [stop("russian-empire", "origin"), stop("galveston", "settled")],
      legs: [{ from: "russian-empire", to: "galveston", uncertain: true }],
    });
  }

  const moses = livingSafe(people.get("I82"));
  const mary = livingSafe(people.get("I76"));
  if (moses?.immigration && /Galicia/i.test(moses.immigration)) {
    journeys.push({
      id: "harr",
      line: "Harr",
      title: "Harr line to Denver and Galveston",
      peopleIds: ["I82", "I83", "I76", "I77"].filter((id) => people.has(id)),
      years: "In the United States by 1905 · Galveston",
      summary: [moses.immigration, mary?.immigration].filter(Boolean).join(" "),
      stops: [stop("galicia", "origin"), stop("denver", "via"), stop("galveston", "settled")],
      legs: [
        { from: "galicia", to: "denver", uncertain: true },
        { from: "denver", to: "galveston", uncertain: true },
      ],
    });
  }

  const argovitz = livingSafe(people.get("I390"));
  if (argovitz?.immigration && /Poland/i.test(argovitz.immigration) && /Dallas/i.test(argovitz.immigration)) {
    journeys.push({
      id: "argovitz",
      line: "Argovitz",
      title: "Argovitz line to Dallas",
      peopleIds: ["I390", "I391"].filter((id) => people.has(id)),
      years: "Dallas before 1916",
      summary: argovitz.immigration,
      stops: [stop("poland", "origin"), stop("dallas", "settled")],
      legs: [{ from: "poland", to: "dallas", uncertain: true }],
    });
  }

  return journeys;
}
