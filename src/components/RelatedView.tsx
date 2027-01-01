"use client";

import { useMemo, useState } from "react";
import { PersonPicker } from "./PersonPicker";
import { FRASIER_ID, SAMMY_ID, relate } from "@/lib/kinship";
import type { FamilyData, Person } from "@/lib/types";

export function RelatedView({
  data,
  initialB,
  onOpen,
  onScroll,
}: {
  data: FamilyData;
  initialB?: Person | null;
  onOpen: (person: Person) => void;
  onScroll?: (top: number) => void;
}) {
  const people = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data]);
  const sorted = useMemo(
    () => [...data.people].sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [data.people],
  );
  const [personA, setPersonA] = useState<Person | null>(people.get(SAMMY_ID) ?? null);
  const [personB, setPersonB] = useState<Person | null>(initialB ?? null);
  const result = personA && personB ? relate(data, personA.id, personB.id) : null;

  return (
    <div className="panel related-panel" onScroll={(event) => onScroll?.(event.currentTarget.scrollTop)}>
      <p className="hint">Choose two people. Person A starts as Sammy.</p>
      <PersonPicker label="Person A" people={sorted} value={personA} onChange={setPersonA} />
      <PersonPicker label="Person B" people={sorted} value={personB} onChange={setPersonB} />
      <div className="related-anchors">
        <button className="chip" type="button" onClick={() => setPersonA(people.get(SAMMY_ID) ?? null)}>
          Sammy
        </button>
        <button className="chip" type="button" onClick={() => setPersonA(people.get(FRASIER_ID) ?? null)}>
          Frasier
        </button>
      </div>
      {result && personA && personB ? (
        <section className="related-result">
          <p className="related-kicker">{result.label}</p>
          <h2>{result.sentence}</h2>
          <ol className="related-path">
            {result.path.map((step, index) => (
              <li key={`${step.id}-${index}`}>
                <button
                  type="button"
                  onClick={() => {
                    const person = people.get(step.id);
                    if (person) onOpen(person);
                  }}
                >
                  {step.name}
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : (
        <div className="empty-state">
          <strong>Pick the second person</strong>
          <p>The relationship and the path through the family will show here.</p>
        </div>
      )}
    </div>
  );
}
