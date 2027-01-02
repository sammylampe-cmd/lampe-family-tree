import type { FamilyData, Person } from "./types";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function niceDate(value: string | null | undefined) {
  if (!value) return "";
  const about = /^ABT\s/i.test(value);
  const raw = value.replace(/^ABT\s/i, "");
  const m = raw.match(/^(?:(\d{1,2}) )?([A-Za-z]{3}) (\d{4})$/);
  let out = raw;
  if (m) {
    const month = MONTHS.find((x) => x.toLowerCase() === m[2].toLowerCase()) ?? m[2];
    out = m[1] ? `${month} ${m[1]}, ${m[3]}` : `${month} ${m[3]}`;
  }
  return about ? `About ${out}` : out;
}

export function nicePlace(value: string | null | undefined) {
  return (value ?? "").replace(/, (USA|United States)$/, "");
}

export function lifespan(p: Person) {
  if (p.living) return "";
  if (p.birthYear && p.deathYear) return `${p.birthYear}–${p.deathYear}`;
  if (p.birthYear) return `Born ${p.birthYear}`;
  if (p.deathYear) return `Died ${p.deathYear}`;
  return "";
}

export function isMinor(p: Person) {
  return p.living && p.generation === 1;
}

export function surnameOf(p: Person) {
  if (p.childNamesOnly || p.nameUnknown) return "";
  const last = p.surname;
  return p.shortName.endsWith(last) ? "" : last;
}

export function initials(p: Person) {
  if (p.nameUnknown) return "?";
  const parts = (p.childNamesOnly ? p.shortName : p.displayName).replace(/"[^"]+"|\([^)]*\)/g, "").replace(/,? (?:Jr|Sr|II|III|IV)\.?$/, "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  const first = p.shortName[0] && !p.nameUnknown ? p.shortName[0] : parts[0][0];
  const last = p.childNamesOnly ? "" : p.surname[0] ?? "";
  return (first + last).toUpperCase();
}

export function paragraphs(text: string) {
  const out: string[] = [];
  let current = "";
  for (const s of text.split(/(?<=[a-z0-9)"”]{2}[.!?])\s+(?=[A-Z"])/)) {
    current = current ? `${current} ${s}` : s;
    if (current.length > 260) {
      out.push(current);
      current = "";
    }
  }
  if (current && out.length && current.length < 120) out[out.length - 1] += ` ${current}`;
  else if (current) out.push(current);
  return out;
}

export function domain(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function safeUrl(url: string | null | undefined) {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

export function fold(s: string) {
  return s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f'’]/g, "").replace(/ł/g, "l").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
}

export function nameHay(p: Person) {
  return fold(`${p.displayName} ${p.profileName} ${p.shortName} ${p.surname}`);
}

export function findPeople(people: Person[], query: string, bias?: (p: Person) => number) {
  const q = fold(query);
  if (!q) return [];
  const words = q.split(" ");
  return people
    .map((p) => ({ p, hay: nameHay(p) }))
    .filter(({ hay }) => words.every((w) => hay.includes(w)))
    .map(({ p, hay }) => ({ p, rank: (fold(p.shortName) === q ? 0 : hay.startsWith(q) ? 1 : ` ${hay}`.includes(` ${words[0]}`) ? 2 : 3) + (p.directLine ? 0 : 0.5) + (p.childNamesOnly && !fold(p.shortName).includes(words[0]) ? 1 : 0) + (bias?.(p) ?? 0) }))
    .sort((a, b) => a.rank - b.rank || a.p.displayName.localeCompare(b.p.displayName))
    .map(({ p }) => p);
}

export function familyOf(data: FamilyData, a: string, b: string) {
  return data.families.find((f) => (f.husband === a && f.wife === b) || (f.husband === b && f.wife === a));
}

export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

export function store(key: string, value?: string | null) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
  return null;
}

export function curly(s: string) {
  return s.replace(/"([^"]+)"/g, "“$1”");
}

export function cap(s: string) {
  return s.replace(/^./, (c) => c.toUpperCase());
}

export function branchName(b: string) {
  return b.replace(/ \/ /g, " & ");
}

export function ageAtDeath(p: Person) {
  if (p.living || !p.birthYear || !p.deathYear) return null;
  let age = p.deathYear - p.birthYear;
  const md = (v?: string | null) => {
    const m = v?.match(/^(\d{1,2}) ([A-Za-z]{3}) /);
    const i = m ? MONTHS.findIndex((x) => x.toLowerCase() === m[2].toLowerCase()) : -1;
    return m && i >= 0 ? i * 40 + Number(m[1]) : null;
  };
  const [a, b] = [md(p.birth?.date), md(p.death?.date)];
  if (a !== null && b !== null && b < a) age -= 1;
  return age >= 0 && age < 115 ? { age, exact: a !== null && b !== null } : null;
}

// Everyone in a person's direct line, above and below.
export function lineage(people: Map<string, Person>, id: string) {
  const up = new Set<string>(), down = new Set<string>();
  const walk = (from: string, key: "parentLinks" | "childLinks", seen: Set<string>) => {
    for (const l of people.get(from)?.[key] ?? []) {
      if (l.type === "step-parent" || seen.has(l.id)) continue;
      seen.add(l.id);
      walk(l.id, key, seen);
    }
  };
  walk(id, "parentLinks", up);
  walk(id, "childLinks", down);
  return { up, down };
}
