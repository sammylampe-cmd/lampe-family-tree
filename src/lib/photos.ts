import type { Person } from "./types";

export type PhotoRecord = {
  personIds: string[];
  file: string;
  thumb: string | null;
  kind: string;
  caption: string;
  year: number | null;
  sourceUrl: string | null;
  confidence: string;
  primary: boolean;
};

let pending: Promise<PhotoRecord[]> | null = null;

function asRecord(value: unknown): PhotoRecord | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const personIds = Array.isArray(item.personIds)
    ? item.personIds.filter((id): id is string => typeof id === "string")
    : typeof item.personId === "string"
      ? [item.personId]
      : [];
  if (!personIds.length || typeof item.file !== "string" || !item.file) return null;
  return {
    personIds,
    file: item.file.replace(/^\/+/, ""),
    thumb: typeof item.thumb === "string" && item.thumb ? item.thumb.replace(/^\/+/, "") : null,
    kind: typeof item.kind === "string" ? item.kind : "portrait",
    caption: typeof item.caption === "string" ? item.caption : "",
    year: typeof item.year === "number" ? item.year : null,
    sourceUrl: typeof item.sourceUrl === "string" ? item.sourceUrl : null,
    confidence: typeof item.confidence === "string" ? item.confidence : "",
    primary: item.primary === true,
  };
}

export function parseManifest(payload: unknown): PhotoRecord[] {
  const list = Array.isArray(payload)
    ? payload
    : payload && typeof payload === "object" && Array.isArray((payload as { photos?: unknown }).photos)
      ? (payload as { photos: unknown[] }).photos
      : [];
  return list.map(asRecord).filter((item): item is PhotoRecord => Boolean(item));
}

export function loadPhotoManifest(url: string) {
  if (!pending) {
    pending = fetch(url)
      .then((response) => (response.ok ? response.json() : []))
      .then(parseManifest)
      .catch(() => []);
  }
  return pending;
}

export function isMinor(person: Person | undefined) {
  return Boolean(person?.living && person.generation === 1);
}

export function showsMinor(record: PhotoRecord, people: ReadonlyMap<string, Person>) {
  return record.personIds.some((id) => isMinor(people.get(id)));
}

export function photosFor(records: PhotoRecord[], personId: string, people?: ReadonlyMap<string, Person>) {
  return records.filter((record) => record.personIds.includes(personId) && !(people && showsMinor(record, people)));
}

export function primaryPortrait(records: PhotoRecord[], personId: string, people?: ReadonlyMap<string, Person>) {
  const portraits = photosFor(records, personId, people).filter((record) => record.kind === "portrait");
  return portraits.find((record) => record.primary) ?? portraits[0] ?? null;
}

export function storyPhoto(records: PhotoRecord[], personId: string, people?: ReadonlyMap<string, Person>) {
  const mine = photosFor(records, personId, people);
  return (
    mine.find((record) => record.kind === "portrait" && record.primary) ??
    mine.find((record) => record.kind === "portrait") ??
    mine.find((record) => record.kind === "group") ??
    mine.find((record) => record.kind === "headstone") ??
    mine[0] ??
    null
  );
}

const JOURNEY_KIND_ORDER: Record<string, number> = {
  portrait: 0,
  document: 1,
  headstone: 2,
  group: 3,
  other: 4,
};

export function journeyPhotos(records: PhotoRecord[], personIds: string[], people?: ReadonlyMap<string, Person>) {
  const ids = new Set(personIds);
  return records
    .filter((record) => record.personIds.some((id) => ids.has(id)) && !(people && showsMinor(record, people)))
    .sort((a, b) => (JOURNEY_KIND_ORDER[a.kind] ?? 9) - (JOURNEY_KIND_ORDER[b.kind] ?? 9));
}

export function photoSrc(file: string, base = "") {
  if (/^https?:\/\//.test(file)) return file;
  const clean = file.replace(/^photos\//, "");
  return `${base}/photos/${clean}`;
}

export function avatarSrc(record: PhotoRecord, base = "") {
  return photoSrc(record.thumb || record.file, base);
}

export function storySrc(record: PhotoRecord, base = "") {
  return record.kind === "portrait" ? avatarSrc(record, base) : photoSrc(record.file, base);
}
