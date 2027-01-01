"use client";

import { useMemo, useState } from "react";
import { VirtualList } from "./VirtualList";
import { buildTimeline } from "@/lib/timeline-events";
import type { FamilyData, FilterId, Person } from "@/lib/types";

const FILTERS: { id: FilterId; label: string }[] = [
  { id: "all", label: "Everyone" },
  { id: "sammy", label: "Sammy's side" },
  { id: "frasier", label: "Frasier's side" },
  { id: "direct", label: "Direct line" },
  { id: "laviage", label: "Laviage & Nathan" },
];

export function TimelineView({
  data,
  onOpen,
  onScroll,
}: {
  data: FamilyData;
  onOpen: (person: Person) => void;
  onScroll?: (top: number) => void;
}) {
  const [filter, setFilter] = useState<FilterId>("all");
  const [world, setWorld] = useState(true);
  const people = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data]);
  const events = useMemo(() => buildTimeline(data, filter, world), [data, filter, world]);

  return (
    <div className="panel" onScroll={(event) => onScroll?.(event.currentTarget.scrollTop)}>
      <div className="segmented filters" role="tablist" aria-label="Timeline filters">
        {FILTERS.map((item) => (
          <button key={item.id} type="button" className={filter === item.id ? "active" : ""} onClick={() => setFilter(item.id)}>
            {item.label}
          </button>
        ))}
      </div>
      <button className={`chip ${world ? "active" : ""}`} type="button" onClick={() => setWorld((value) => !value)} style={{ margin: "10px 0" }}>
        {world ? "World events on" : "World events off"}
      </button>
      <p className="hint">Living people are left off dated events. Only years recorded in the family data are shown.</p>
      <VirtualList
        items={events}
        rowHeight={108}
        height={Math.max(320, (typeof window === "undefined" ? 640 : window.innerHeight) - 280)}
        empty={
          <div className="empty-state">
            <strong>No dated events</strong>
            <p>Events appear here when a year is recorded.</p>
          </div>
        }
        onScroll={onScroll}
        render={(event) => (
          <button
            className={`time-row ${event.kind === "world" ? "world-row" : ""}`}
            type="button"
            onClick={() => {
              const person = event.personIds.map((id) => people.get(id)).find(Boolean);
              if (person) onOpen(person);
            }}
          >
            <div className="time-year">{event.endYear ? `${event.year}–${event.endYear}` : event.year}</div>
            <div>
              <strong>{event.title}</strong>
              <div className="hint">{event.kind === "world" ? event.detail : event.detail || "Family event"}</div>
            </div>
          </button>
        )}
      />
    </div>
  );
}
