"use client";

import { useState } from "react";
import { withBase } from "@/lib/base-path";
import type { Person } from "@/lib/types";

export function initials(person: Person) {
  if (person.nameUnknown) return "?";
  const source = person.childNamesOnly ? person.shortName : person.displayName;
  const parts = source.replace(/"[^"]+"/g, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function Avatar({ person, large = false }: { person: Person; large?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <div className={`avatar ${person.side} ${person.hasPhoto ? "has-photo" : ""} ${person.nameUnknown ? "unknown" : ""}`} style={large ? { width: 76, height: 76, fontSize: 24 } : undefined}>
      <span className="avatar-fallback">{initials(person)}</span>
      {person.hasPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={withBase(`/photos/${person.id}`)}
          alt=""
          loading="lazy"
          decoding="async"
          className={loaded ? "loaded" : ""}
          onLoad={() => setLoaded(true)}
        />
      ) : null}
    </div>
  );
}
