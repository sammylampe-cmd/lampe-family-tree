"use client";

import { useState } from "react";
import { BASE_PATH } from "@/lib/base-path";
import { usePhotoManifest } from "@/lib/photo-store";
import { photoSrc, primaryPortrait } from "@/lib/photos";
import type { Person } from "@/lib/types";

export function initials(person: Person) {
  if (person.nameUnknown) return "?";
  const source = person.childNamesOnly ? person.shortName : person.displayName;
  const parts = source.replace(/"[^"]+"/g, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[parts.length - 1][0] ?? ""}`.toUpperCase();
}

export function canShowPhotos(person: Person) {
  return !person.living || Boolean(person.bio);
}

export function Avatar({ person, large = false }: { person: Person; large?: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const base = BASE_PATH;
  const records = usePhotoManifest(`${BASE_PATH}/photos/manifest.json`);
  const portrait = canShowPhotos(person) ? primaryPortrait(records, person.id) : null;
  const src = portrait ? photoSrc(portrait.file, base) : null;
  return (
    <div className={`avatar ${person.side} ${src ? "has-photo" : ""} ${person.nameUnknown ? "unknown" : ""}`} style={large ? { width: 76, height: 76, fontSize: 24 } : undefined}>
      <span className="avatar-fallback">{initials(person)}</span>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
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
