export type Confidence = "Confirmed" | "Probable" | "Possible";
export type Side = "sammy" | "frasier" | "both";

export type LifeEvent = {
  date: string | null;
  place: string | null;
} | null;

export type PlaceRef = {
  id: string;
  label: string;
  region: string;
  raw: string;
  lat: number | null;
  lng: number | null;
};

export type ParentLink = {
  id: string;
  type: string;
};

export type ChildLink = {
  id: string;
  type: string;
};

export type SpouseLink = {
  id: string;
  type: string;
  order: number | null;
};

export type SourceRef = {
  label: string;
  url: string | null;
};

export type Person = {
  id: string;
  given: string;
  surname: string;
  displayName: string;
  profileName: string;
  shortName: string;
  nameUnknown?: boolean;
  middleName: string | null;
  sex: string | null;
  living: boolean;
  childNamesOnly: boolean;
  birth: LifeEvent;
  death: LifeEvent;
  burial: LifeEvent;
  birthYear: number | null;
  deathYear: number | null;
  story: string;
  bio?: string;
  note: string;
  confidence: Confidence;
  generation: number;
  side: Side;
  branch: string;
  directLine: boolean;
  laviageNathan: boolean;
  famc: string | null;
  fams: string[];
  parentIds: string[];
  parentLinks: ParentLink[];
  childIds: string[];
  childLinks: ChildLink[];
  spouseIds: string[];
  spouseLinks: SpouseLink[];
  siblingIds: string[];
  sourceIds: string[];
  sourceRefs: SourceRef[];
  places: PlaceRef[];
  relationship?: string;
  immigration?: string;
  hasPhoto?: boolean;
  photoCredit?: string | null;
  callout?: string;
  calloutLinks?: string[];
  hideFromTree?: boolean;
};

export type Family = {
  id: string;
  husband: string | null;
  wife: string | null;
  children: string[];
  marriage: LifeEvent;
  marriageNote: string | null;
  marriageYear: number | null;
  divorced: boolean;
  divorceYear: number | null;
  confidence: Confidence;
  onTree: boolean;
};

export type Source = {
  id: string;
  number: number;
  title: string;
  detail: string;
  urls: string[];
};

export type Place = {
  id: string;
  label: string;
  region: string;
  lat: number;
  lng: number;
};

export type ExtraRelation = {
  from: string;
  to: string;
  type: string;
  label: string;
  confidence: Confidence;
};

export type FamilyData = {
  meta: {
    title: string;
    updated: string;
    focusIds: string[];
    peopleCount: number;
    generations: number;
  };
  people: Person[];
  families: Family[];
  sources: Source[];
  places: Place[];
  extraRelations: ExtraRelation[];
  callout: {
    id: string;
    title: string;
    summary: string;
    marriages: { familyId: string; husband: string; wife: string; note: string }[];
  };
};

export type FilterId = "all" | "sammy" | "frasier" | "direct" | "laviage";
