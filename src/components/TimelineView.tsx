"use client";

import { useMemo, useState } from "react";
import { VirtualList } from "./VirtualList";
import type { FamilyData, Person } from "@/lib/types";

const GENERATIONS = [7, 6, 5, 4, 3, 2, 1];

const LABELS: Record<number, string> = {
  1: "Brooks and Lottie",
  2: "Parents’ generation",
  3: "Grandparents’ generation",
  4: "Great-grandparents’ generation",
  5: "2× great-grandparents’ generation",
  6: "3× great-grandparents’ generation",
  7: "4× great-grandparents’ generation",
};

export function TimelineView({
  data,
  onOpen,
  onScroll,
}: {
  data: FamilyData;
  onOpen: (person: Person) => void;
  onScroll?: (top: number) => void;
}) {
  const [open, setOpen] = useState<number | null>(1);
  const grouped = useMemo(() => {
    const map = new Map<number, Person[]>();
    for (const generation of GENERATIONS) {
      map.set(
        generation,
        data.people
          .filter((person) => person.generation === generation)
          .sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.displayName.localeCompare(b.displayName)),
      );
    }
    return map;
  }, [data]);

  return (
    <div className="panel" onScroll={(event) => onScroll?.(event.currentTarget.scrollTop)}>
      <p className="hint">Living people appear without dates. Open one generation at a time.</p>
      {GENERATIONS.map((generation) => {
        const people = grouped.get(generation) ?? [];
        const expanded = open === generation;
        return (
          <section key={generation} className="timeline-gen">
            <button className="gen-toggle" type="button" onClick={() => setOpen(expanded ? null : generation)}>
              <h3>{LABELS[generation]}</h3>
              <span>{people.length}</span>
            </button>
            {expanded &&
              (people.length === 0 ? (
                <div className="empty-state">
                  <strong>No one in this generation</strong>
                  <p>People appear here when their generation is recorded.</p>
                </div>
              ) : (
                <VirtualList
                  items={people}
                  rowHeight={96}
                  height={Math.min(480, Math.max(96, people.length * 96))}
                  render={(person) => (
                    <button className="time-row" type="button" onClick={() => onOpen(person)}>
                      <div className="time-year">
                        {person.living ? "Living" : person.birthYear ?? person.deathYear ?? "—"}
                      </div>
                      <div>
                        <strong className={person.nameUnknown ? "unknown" : undefined}>{person.displayName}</strong>
                        <div className="hint">
                          {person.living
                            ? person.relationship
                            : [person.birthYear && person.deathYear ? `${person.birthYear}–${person.deathYear}` : null, person.birth?.place ?? person.death?.place]
                                .filter(Boolean)
                                .join(" · ")}
                        </div>
                      </div>
                    </button>
                  )}
                />
              ))}
          </section>
        );
      })}
    </div>
  );
}
