import type {
  Confidence,
  ExtraRelation,
  Family,
  FamilyData,
  LifeEvent,
  Person,
  Place,
  PlaceRef,
  Side,
  Source,
} from "./types";

type RawNamed = {
  id: string;
  note: string;
  confidence: string;
  source: string;
};

type RawPerson = {
  id: string;
  name: string;
  middleName?: string;
  relationship: string;
  generation: number;
  side: Side;
  branch: string;
  sex: string | null;
  direct: boolean;
  living: boolean;
  dates: { display: string | null; birth: string | null; death: string | null };
  places: {
    display: string | null;
    birth: string | null;
    death: string | null;
    burial: string | null;
  };
  relationships: {
    parents: { id: string; type: string }[];
    children: { id: string; type: string }[];
    spouses: { id: string; family: string; order: number; marriage: unknown; type: string }[];
    siblings: string[];
    other: { id: string; type: string }[];
    namedAfter: RawNamed[];
    namesakes: RawNamed[];
  };
  confidence: string;
  sources: { label: string; url: string | null }[];
  story: string | null;
  bio?: string | null;
  immigration?: string | null;
};

type RawFamily = {
  id: string;
  partners: string[];
  children: { id: string; type: string }[];
  marriage: { date: string | null; place: string | null; note: string | null } | null;
};

export type RawTree = {
  title: string;
  updated: string;
  counts: { people: number; generations: number; confirmed: number; probable: number; possible: number };
  people: RawPerson[];
  families: RawFamily[];
};

const PLACE_TABLE = [
  { match: /Halethorpe/i, id: "halethorpe", label: "Halethorpe", region: "Maryland", lat: 39.237, lng: -76.675 },
  { match: /Rosedale/i, id: "rosedale", label: "Rosedale", region: "Maryland", lat: 39.32, lng: -76.516 },
  { match: /Baltimore/i, id: "baltimore", label: "Baltimore", region: "Maryland", lat: 39.29, lng: -76.612 },
  { match: /Norfolk/i, id: "norfolk", label: "Norfolk", region: "Virginia", lat: 36.851, lng: -76.286 },
  { match: /Alexandria/i, id: "alexandria", label: "Alexandria", region: "Virginia", lat: 38.805, lng: -77.047 },
  { match: /Williamsburg/i, id: "williamsburg", label: "Williamsburg", region: "Virginia", lat: 37.271, lng: -76.708 },
  { match: /Newport News/i, id: "newport-news", label: "Newport News", region: "Virginia", lat: 37.087, lng: -76.473 },
  { match: /Washington/i, id: "washington", label: "Washington, DC", region: "District of Columbia", lat: 38.907, lng: -77.037 },
  { match: /Paterson/i, id: "paterson", label: "Paterson", region: "New Jersey", lat: 40.917, lng: -74.172 },
  { match: /Hitchcock/i, id: "hitchcock", label: "Hitchcock", region: "Texas", lat: 29.348, lng: -95.016 },
  { match: /Houston|Harris County/i, id: "houston", label: "Houston", region: "Texas", lat: 29.76, lng: -95.37 },
  { match: /Galveston/i, id: "galveston", label: "Galveston", region: "Texas", lat: 29.301, lng: -94.798 },
  { match: /Fort Bend/i, id: "fort-bend", label: "Fort Bend County", region: "Texas", lat: 29.569, lng: -95.814 },
  { match: /Beaumont/i, id: "beaumont", label: "Beaumont", region: "Texas", lat: 30.086, lng: -94.102 },
  { match: /Tyler/i, id: "tyler", label: "Tyler", region: "Texas", lat: 32.351, lng: -95.301 },
  { match: /Mexia/i, id: "mexia", label: "Mexia", region: "Texas", lat: 31.68, lng: -96.482 },
  { match: /Bryan/i, id: "bryan", label: "Bryan", region: "Texas", lat: 30.674, lng: -96.37 },
  { match: /Austin/i, id: "austin", label: "Austin", region: "Texas", lat: 30.267, lng: -97.743 },
  { match: /Borger/i, id: "borger", label: "Borger", region: "Texas", lat: 35.668, lng: -101.397 },
  { match: /Dallas/i, id: "dallas", label: "Dallas", region: "Texas", lat: 32.777, lng: -96.797 },
  { match: /Fort Worth/i, id: "fort-worth", label: "Fort Worth", region: "Texas", lat: 32.755, lng: -97.331 },
  { match: /San Diego/i, id: "san-diego", label: "San Diego", region: "California", lat: 32.716, lng: -117.161 },
  { match: /Hughson|Stanislaus/i, id: "hughson", label: "Hughson", region: "California", lat: 37.597, lng: -120.866 },
  { match: /Little Rock/i, id: "little-rock", label: "Little Rock", region: "Arkansas", lat: 34.747, lng: -92.29 },
  { match: /Boynton Beach/i, id: "boynton", label: "Boynton Beach", region: "Florida", lat: 26.532, lng: -80.091 },
  { match: /Lake Worth/i, id: "lake-worth", label: "Lake Worth", region: "Florida", lat: 26.617, lng: -80.072 },
  { match: /Miami/i, id: "miami", label: "Miami", region: "Florida", lat: 25.762, lng: -80.192 },
  { match: /Orlando/i, id: "orlando", label: "Orlando", region: "Florida", lat: 28.538, lng: -81.379 },
  { match: /New York/i, id: "new-york", label: "New York", region: "New York", lat: 40.713, lng: -74.006 },
  { match: /Portland/i, id: "portland", label: "Portland", region: "Oregon", lat: 45.515, lng: -122.679 },
  { match: /Denver/i, id: "denver", label: "Denver", region: "Colorado", lat: 39.739, lng: -104.99 },
  { match: /Phoenix/i, id: "phoenix", label: "Phoenix", region: "Arizona", lat: 33.448, lng: -112.074 },
  { match: /Fremont/i, id: "fremont", label: "Fremont", region: "Nebraska", lat: 41.433, lng: -96.498 },
  { match: /New Orleans/i, id: "new-orleans", label: "New Orleans", region: "Louisiana", lat: 29.951, lng: -90.072 },
  { match: /Lafayette/i, id: "lafayette", label: "Lafayette", region: "Louisiana", lat: 30.224, lng: -92.02 },
  { match: /Massachusetts/i, id: "massachusetts", label: "Massachusetts", region: "Massachusetts", lat: 42.407, lng: -71.382 },
  { match: /Philadelphia/i, id: "philadelphia", label: "Philadelphia", region: "Pennsylvania", lat: 39.953, lng: -75.165 },
  { match: /Potomac/i, id: "potomac", label: "Potomac", region: "Maryland", lat: 39.018, lng: -77.209 },
  { match: /Briceni|Britchany|Bessarabia/i, id: "briceni", label: "Briceni", region: "Bessarabia", lat: 48.362, lng: 27.078 },
  { match: /Galicia/i, id: "galicia", label: "Galicia", region: "Austria", lat: 49.84, lng: 24.03 },
  { match: /Austria/i, id: "austria", label: "Austria", region: "Austria", lat: 48.208, lng: 16.373 },
  { match: /Lithuania/i, id: "lithuania", label: "Lithuania", region: "Lithuania", lat: 54.687, lng: 25.28 },
  { match: /Poland/i, id: "poland", label: "Poland", region: "Poland", lat: 52.0, lng: 19.0 },
  { match: /Russian Empire|USSR|^Russia$/i, id: "russian-empire", label: "Russian Empire", region: "Eastern Europe", lat: 53.9, lng: 27.567 },
  { match: /^Maryland, USA$/i, id: "maryland", label: "Maryland", region: "Maryland", lat: 39.046, lng: -76.641 },
  { match: /^Texas(, USA)?$/i, id: "texas", label: "Texas", region: "Texas", lat: 31.0, lng: -99.0 },
  { match: /^Florida, USA$/i, id: "florida", label: "Florida", region: "Florida", lat: 27.665, lng: -81.516 },
];

const CONFIDENCE: Record<string, Confidence> = {
  confirmed: "Confirmed",
  probable: "Probable",
  possible: "Possible",
};

function titleConfidence(value: string): Confidence {
  return CONFIDENCE[value.toLowerCase()] ?? "Possible";
}

function yearOf(value: string | null): number | null {
  if (!value) return null;
  const match = value.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  return match ? Number(match[1]) : null;
}

function event(date: string | null, place: string | null): LifeEvent {
  if (!date && !place) return null;
  return { date, place };
}

function resolvePlace(raw: string): PlaceRef {
  for (const place of PLACE_TABLE) {
    if (place.match.test(raw)) {
      return { id: place.id, label: place.label, region: place.region, raw, lat: place.lat, lng: place.lng };
    }
  }
  return {
    id: raw.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    label: raw,
    region: "",
    raw,
    lat: null,
    lng: null,
  };
}

function escapeName(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function withoutMiddleName(name: string, middleName: string | null) {
  if (!middleName) return name;
  return name.replace(new RegExp(`\\b${escapeName(middleName)}\\b`), "").replace(/\s+/g, " ").trim() || name;
}

function profileNameFor(name: string, middleName: string | null, child: boolean) {
  const hasMiddle = Boolean(middleName && new RegExp(`\\b${escapeName(middleName)}\\b`).test(name));
  let withMiddle = name;
  if (middleName && !hasMiddle) {
    const parts = name.trim().split(/\s+/);
    withMiddle = parts.length > 1
      ? `${parts.slice(0, -1).join(" ")} ${middleName} ${parts[parts.length - 1]}`
      : `${name} ${middleName}`;
  }
  if (!child) return withMiddle;
  return /\bLampe\b/.test(withMiddle) ? withMiddle : `${withMiddle} Lampe`;
}

function splitName(name: string) {
  const cleaned = name.replace(/"[^"]+"/g, " ").replace(/\s+/g, " ").trim();
  const parts = cleaned.split(" ").filter(Boolean);
  const given = parts[0] ?? name;
  const surname = parts.length > 1 ? parts[parts.length - 1].replace(/[()]/g, "") : "";
  const nickname = name.match(/"([^"]+)"/)?.[1];
  const shortName = nickname || given;
  return { given, surname, shortName };
}

function uniquePlaces(values: Array<string | null>): PlaceRef[] {
  const seen = new Set<string>();
  const places: PlaceRef[] = [];
  for (const value of values) {
    if (!value) continue;
    const place = resolvePlace(value);
    if (seen.has(place.id)) continue;
    seen.add(place.id);
    places.push(place);
  }
  return places;
}

const ATTRIBUTION = /(?:confirmed\s+per|per|confirmed\s+by|from)\s+Sammy(?:\s*\([^)]*\))?/gi;

function plainFact(value: string | null | undefined) {
  if (!value) return "";
  return value
    .replace(ATTRIBUTION, "")
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:])/g, "$1")
    .replace(/,\./g, ".")
    .replace(/^[\s;,:]+|[\s;,:]+$/g, "")
    .trim();
}

function storyWithoutImmigration(story: string | null | undefined, immigration: string) {
  const cleaned = plainFact(story);
  if (!immigration) return cleaned;
  const prefixed = `Immigration: ${immigration}`;
  if (cleaned === prefixed) return "";
  if (cleaned.startsWith(prefixed)) return cleaned.slice(prefixed.length).trim();
  return cleaned;
}

function documentSources(sources: { label: string; url: string | null }[]) {
  return sources
    .map((source) => ({
      label: plainFact(source.label),
      url: source.url,
    }))
    .filter((source) => source.label && !/^(?:confirmed\s+)?per\s+sammy$/i.test(source.label));
}

function calloutFor(person: RawPerson, byId: Map<string, RawPerson>) {
  const links: string[] = [];
  const lines: string[] = [];
  for (const item of person.relationships.namedAfter) {
    const other = byId.get(item.id);
    if (!other) continue;
    links.push(item.id);
    lines.push(`${item.note}: ${other.name}.`);
  }
  for (const item of person.relationships.namesakes) {
    const other = byId.get(item.id);
    if (!other) continue;
    links.push(item.id);
    const shown = other.middleName ? `${other.name} ${other.middleName}` : other.name;
    lines.push(`${shown}: ${item.note}.`);
  }
  if (!lines.length) return { callout: undefined, calloutLinks: undefined };
  return { callout: lines.join(" "), calloutLinks: [...new Set(links)] };
}

export function normalizeTree(raw: RawTree): FamilyData {
  const byId = new Map(raw.people.map((person) => [person.id, person]));
  const sourceIndex = new Map<string, Source>();
  const sources: Source[] = [];

  function sourceId(label: string, url: string | null) {
    const key = `${label}|${url ?? ""}`;
    const existing = sourceIndex.get(key);
    if (existing) return existing.id;
    const source: Source = {
      id: `S${sources.length + 1}`,
      number: sources.length + 1,
      title: label,
      detail: label,
      urls: url ? [url] : [],
    };
    sources.push(source);
    sourceIndex.set(key, source);
    return source.id;
  }

  const people: Person[] = raw.people.map((person) => {
    const names = splitName(person.name);
    const middleName = person.middleName ?? null;
    const childNamesOnly = person.id === "I1" || person.id === "I2";
    const nameUnknown = /\(name unknown\)/i.test(person.name);
    const regularName = nameUnknown ? "Name unknown" : withoutMiddleName(person.name, middleName);
    const displayName = regularName;
    const profileName = nameUnknown ? "Name unknown" : profileNameFor(person.name, middleName, childNamesOnly);
    const places = uniquePlaces([
      person.places.birth,
      person.places.death,
      person.places.burial,
      person.places.display,
    ]);
    const { callout, calloutLinks } = calloutFor(person, byId);
    const sourceRefs = documentSources(person.sources);
    const sourceIds = sourceRefs.map((source) => sourceId(source.label, source.url));
    return {
      id: person.id,
      given: names.given,
      surname: childNamesOnly ? "" : names.surname,
      displayName,
      profileName,
      shortName: nameUnknown
        ? "Name unknown"
        : childNamesOnly
          ? person.name
          : splitName(regularName).shortName,
      nameUnknown,
      middleName,
      sex: person.sex,
      living: person.living,
      childNamesOnly,
      birth: event(person.dates.birth, person.places.birth),
      death: event(person.dates.death, person.places.death),
      burial: event(null, person.places.burial),
      birthYear: yearOf(person.dates.birth),
      deathYear: yearOf(person.dates.death),
      story: storyWithoutImmigration(person.story, plainFact(person.immigration)),
      bio: plainFact(person.bio),
      note: person.dates.display ?? "",
      confidence: titleConfidence(person.confidence),
      generation: person.generation,
      side: person.side,
      branch: person.branch,
      directLine: person.direct,
      laviageNathan: /Laviage|Nathan/i.test(person.branch),
      famc: person.relationships.parents[0]?.id ?? null,
      fams: person.relationships.spouses.map((spouse) => spouse.family),
      parentIds: person.relationships.parents.map((parent) => parent.id),
      parentLinks: person.relationships.parents.map((parent) => ({ id: parent.id, type: parent.type })),
      childIds: person.relationships.children.map((child) => child.id),
      childLinks: person.relationships.children.map((child) => ({ id: child.id, type: child.type })),
      spouseIds: person.relationships.spouses.map((spouse) => spouse.id),
      spouseLinks: person.relationships.spouses.map((spouse) => ({
        id: spouse.id,
        type: spouse.type,
        order: spouse.order ?? null,
      })),
      siblingIds: person.relationships.siblings,
      sourceIds,
      sourceRefs,
      places,
      relationship: plainFact(person.relationship),
      immigration: plainFact(person.immigration),
      callout,
      calloutLinks,
      hideFromTree: person.id === "I13",
    };
  });

  const peopleById = new Map(people.map((person) => [person.id, person]));

  const families: Family[] = raw.families.map((family) => {
    const partners = family.partners
      .map((id) => peopleById.get(id))
      .filter((person): person is Person => Boolean(person));
    const male = partners.find((person) => person.sex === "M");
    const female = partners.find((person) => person.sex === "F");
    const husband = male?.id ?? partners[0]?.id ?? null;
    const wife =
      female && female.id !== husband
        ? female.id
        : partners.find((person) => person.id !== husband)?.id ?? null;
    const confidences = [...partners, ...family.children.map((child) => peopleById.get(child.id))]
      .filter((person): person is Person => Boolean(person))
      .map((person) => person.confidence);
    const confidence: Confidence = confidences.includes("Possible")
      ? "Possible"
      : confidences.includes("Probable")
        ? "Probable"
        : "Confirmed";
    const note = family.marriage?.note ?? null;
    const divorced = Boolean(note && /divorc/i.test(note));
    return {
      id: family.id,
      husband,
      wife,
      children: family.children.map((child) => child.id),
      marriage: family.marriage
        ? { date: family.marriage.date, place: family.marriage.place }
        : null,
      marriageNote: note,
      marriageYear: yearOf(family.marriage?.date ?? null),
      divorced,
      divorceYear: divorced ? yearOf(note) : null,
      confidence,
      onTree: true,
    };
  });

  const extraRelations: ExtraRelation[] = [];
  const seenExtra = new Set<string>();
  for (const person of raw.people) {
    for (const other of person.relationships.other) {
      const key = [person.id, other.id].sort().join(":");
      if (seenExtra.has(key)) continue;
      seenExtra.add(key);
      extraRelations.push({
        from: person.id,
        to: other.id,
        type: other.type,
        label: other.type === "first cousin" ? "First cousin" : other.type,
        confidence: "Confirmed",
      });
    }
  }

  const placeMap = new Map<string, Place>();
  for (const person of people) {
    if (person.living) continue;
    for (const place of person.places) {
      if (place.lat == null || place.lng == null) continue;
      if (!placeMap.has(place.id)) {
        placeMap.set(place.id, {
          id: place.id,
          label: place.label,
          region: place.region,
          lat: place.lat,
          lng: place.lng,
        });
      }
    }
  }

  return {
    meta: {
      title: raw.title,
      updated: raw.updated,
      focusIds: ["I1", "I2"],
      peopleCount: raw.counts.people,
      generations: raw.counts.generations,
    },
    people,
    families,
    sources,
    places: [...placeMap.values()],
    extraRelations,
    callout: {
      id: "laviage-nathan",
      title: "Three Laviage–Nathan marriages",
      summary:
        "Three children of Mendel and Rebecca Nathan married three children of Harry and Mary Laviage: Lottie with Sam William, Libby with Eli, and Alexander with Florence. Those marriages created the double-cousin network around Harriet.",
      marriages: [
        {
          familyId: "F15",
          husband: "I57",
          wife: "I58",
          note: "Sam William Laviage married Lottie Nathan in 1932.",
        },
        {
          familyId: "F12",
          husband: "I55",
          wife: "I56",
          note: "Eli Laviage married Libby Nathan.",
        },
        {
          familyId: "F14",
          husband: "I60",
          wife: "I59",
          note: "Alexander Nathan married Florence Laviage.",
        },
      ],
    },
  };
}
