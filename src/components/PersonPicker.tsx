"use client";

import { useMemo, useState } from "react";
import type { Person } from "@/lib/types";

export function PersonPicker({
  label,
  people,
  value,
  onChange,
}: {
  label: string;
  people: Person[];
  value: Person | null;
  onChange: (person: Person) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? people.filter((person) => `${person.displayName} ${person.shortName} ${person.surname}`.toLowerCase().includes(q))
      : people.slice(0, 8);
    return list.slice(0, 12);
  }, [people, query]);

  return (
    <div className="picker">
      <label>
        <span>{label}</span>
        <input
          value={open ? query : value?.displayName ?? ""}
          placeholder="Search by name"
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {open && (
        <div className="picker-list" role="listbox" aria-label={label}>
          {matches.map((person) => (
            <button
              key={person.id}
              type="button"
              onClick={() => {
                onChange(person);
                setOpen(false);
                setQuery("");
              }}
            >
              {person.displayName}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
