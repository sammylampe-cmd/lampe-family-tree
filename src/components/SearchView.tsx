"use client";

import { useDeferredValue, useEffect, useMemo, useState } from "react";
import { VirtualList } from "./VirtualList";
import { tapFeedback } from "@/lib/haptics";
import type { FamilyData, Person } from "@/lib/types";

const RECENTS_KEY = "family-recents";

function matchRank(person: Person, query: string) {
  const names = [person.displayName, person.shortName, person.given, person.surname]
    .filter((value): value is string => Boolean(value))
    .map((value) => value.toLowerCase());
  if (names.some((name) => name === query)) return 0;
  if (names.some((name) => name.startsWith(query))) return 1;
  if (names.some((name) => name.split(/\s+/).some((word) => word.startsWith(query)))) return 2;
  return 3;
}

function haystack(person: Person) {
  return [
    person.displayName,
    person.shortName,
    person.nameUnknown ? "name unknown" : "",
    person.surname,
    person.given,
    person.middleName,
    person.relationship,
    person.bio,
    person.story,
    person.immigration,
    person.branch,
    ...person.places.map((place) => `${place.label} ${place.raw}`),
    person.birth?.place,
    person.death?.place,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

export function SearchView({
  data,
  onOpen,
  onRelated,
  onScroll,
}: {
  data: FamilyData;
  onOpen: (person: Person) => void;
  onRelated?: () => void;
  onScroll?: (top: number) => void;
}) {
  const [query, setQuery] = useState("");
  const [recents, setRecents] = useState<string[]>([]);
  const deferred = useDeferredValue(query);
  const people = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data.people]);
  const index = useMemo(
    () => data.people.map((person) => ({ person, hay: haystack(person) })),
    [data],
  );

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(RECENTS_KEY) ?? "[]") as string[];
      setRecents(stored.filter((id) => people.has(id)).slice(0, 8));
    } catch {
      setRecents([]);
    }
  }, [people]);

  const results = useMemo(() => {
    const q = deferred.trim().toLowerCase();
    if (!q) return [];
    return index
      .filter((entry) => entry.hay.includes(q))
      .map((entry) => ({ person: entry.person, rank: matchRank(entry.person, q) }))
      .sort((a, b) => a.rank - b.rank)
      .map((entry) => entry.person);
  }, [deferred, index]);

  function open(person: Person) {
    tapFeedback();
    const next = [person.id, ...recents.filter((id) => id !== person.id)].slice(0, 8);
    setRecents(next);
    localStorage.setItem(RECENTS_KEY, JSON.stringify(next));
    onOpen(person);
  }

  const recentPeople = recents.map((id) => people.get(id)).filter((person): person is Person => Boolean(person));
  const searching = deferred.trim().length > 0;
  const list = searching ? results : recentPeople;

  return (
    <div className="panel search-panel" onScroll={(event) => onScroll?.(event.currentTarget.scrollTop)}>
      {onRelated && (
        <button className="related-launch" type="button" onClick={onRelated}>
          How are we related
        </button>
      )}
      <label className="search-field">
        <span className="sr-only">Search</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Name, surname, or town"
          autoFocus
        />
      </label>
      <p className="hint">
        {searching
          ? `${results.length} ${results.length === 1 ? "person" : "people"}`
          : recentPeople.length
            ? "Recent"
            : "Search by name, surname, or town."}
      </p>
      <VirtualList
        items={list}
        rowHeight={88}
        height={Math.max(280, (typeof window === "undefined" ? 640 : window.innerHeight) - 250)}
        empty={
          <div className="empty-state">
            <strong>{searching ? "No one matches" : "No recent searches"}</strong>
            <p>{searching ? "Try a surname or a town." : "People you open from search will show up here."}</p>
          </div>
        }
        onScroll={onScroll}
        render={(person) => (
          <button className="result" type="button" onClick={() => open(person)}>
            <strong className={person.nameUnknown ? "unknown" : undefined}>{person.displayName}</strong>
            <div className="hint">
              {[
                person.bio ? "Story" : "",
                person.living
                  ? person.relationship
                  : [person.birth?.place, person.death?.place].filter(Boolean).join(" · ") || person.relationship || person.confidence,
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
          </button>
        )}
      />
    </div>
  );
}
