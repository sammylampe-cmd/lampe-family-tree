"use client";

import { useRef } from "react";
import { Avatar } from "./Avatar";
import { SAMMY_ID, relationToAnchor } from "@/lib/kinship";
import type { FamilyData, Person } from "@/lib/types";

type Props = {
  person: Person;
  data: FamilyData;
  people: Map<string, Person>;
  trail: string[];
  includeRing: boolean;
  onBack: () => void;
  onShowEveryone: () => void;
  onToggleRing: () => void;
  onCrumb: (personId: string) => void;
  onDetails: () => void;
};

function lifeDates(person: Person) {
  if (person.living && person.generation === 1) return "";
  if (person.living) return "Living";
  if (!person.birthYear && !person.deathYear) return "";
  return `${person.birthYear ?? "?"}–${person.deathYear ?? ""}`;
}

function relationshipToSammy(data: FamilyData, person: Person) {
  if (person.id === SAMMY_ID) return "You";
  const related = relationToAnchor(data, person.id, SAMMY_ID);
  if (!related.label || related.label === "no recorded relationship") {
    return person.relationship || "Relationship to Sammy is not recorded";
  }
  return `Sammy's ${related.label}`;
}

export function FocusPeek({
  person,
  data,
  people,
  trail,
  includeRing,
  onBack,
  onShowEveryone,
  onToggleRing,
  onCrumb,
  onDetails,
}: Props) {
  const start = useRef<{ y: number; t: number; lifted: number } | null>(null);
  const dates = lifeDates(person);
  const relation = relationshipToSammy(data, person);

  return (
    <section
      className="focus-peek"
      aria-label={`${person.shortName}, focused`}
      onPointerDown={(event) => {
        if ((event.target as HTMLElement).closest("button, a")) {
          start.current = null;
          return;
        }
        start.current = { y: event.clientY, t: performance.now(), lifted: 0 };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const began = start.current;
        if (!began) return;
        began.lifted = Math.max(began.lifted, began.y - event.clientY);
      }}
      onPointerUp={(event) => {
        const began = start.current;
        start.current = null;
        if (!began) return;
        const dy = event.clientY - began.y;
        const dt = Math.max(16, performance.now() - began.t);
        if (began.lifted > 36 || dy < -36 || dy / dt < -0.45) onDetails();
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
    >
      <div className="focus-peek-grabber" aria-hidden="true" />
      <div className="focus-peek-controls">
        <button type="button" className="chip focus-chip" onClick={onBack}>
          Back
        </button>
        <button type="button" className="chip focus-chip active" onClick={onShowEveryone}>
          Show everyone
        </button>
      </div>
      <div className="focus-peek-person">
        <Avatar person={person} />
        <div>
          <h2>{person.displayName}</h2>
          {dates ? <p className="focus-peek-dates">{dates}</p> : null}
          <p className="focus-peek-relation">{relation}</p>
        </div>
      </div>
      <button type="button" className="focus-peek-details" onClick={onDetails}>
        See details
      </button>
      <div className="focus-peek-meta">
        <button
          type="button"
          className={`chip focus-chip ${includeRing ? "active" : ""}`}
          aria-pressed={includeRing}
          onClick={onToggleRing}
        >
          {includeRing ? "More family" : "Immediate"}
        </button>
        <nav className="focus-crumbs" aria-label="Recent focuses">
          {trail.map((id, index) => {
            const item = people.get(id);
            if (!item) return null;
            return (
              <span key={`${id}-${index}`}>
                {index > 0 && <span className="crumb-sep">›</span>}
                <button type="button" className={id === person.id ? "current" : ""} onClick={() => onCrumb(id)}>
                  {item.shortName}
                </button>
              </span>
            );
          })}
        </nav>
      </div>
    </section>
  );
}
