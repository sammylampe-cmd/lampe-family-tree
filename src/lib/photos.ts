export type PhotoRecord = {
  personIds: string[];
  file: string;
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

export function photosFor(records: PhotoRecord[], personId: string) {
  return records.filter((record) => record.personIds.includes(personId));
}

export function primaryPortrait(records: PhotoRecord[], personId: string) {
  const mine = photosFor(records, personId);
  return mine.find((record) => record.primary && record.kind === "portrait") ?? mine.find((record) => record.primary) ?? null;
}

export function photoSrc(file: string, base = "") {
  if (/^https?:\/\//.test(file)) return file;
  const clean = file.replace(/^photos\//, "");
  return `${base}/photos/${clean}`;
}
