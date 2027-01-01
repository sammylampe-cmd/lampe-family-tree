"use client";

import { photoSrc, photosFor, type PhotoRecord } from "@/lib/photos";
import type { Person } from "@/lib/types";

export function PhotoGallery({
  personId,
  records,
  people,
  base = "",
}: {
  personId: string;
  records: PhotoRecord[];
  people: Person[];
  base?: string;
}) {
  const byId = new Map(people.map((person) => [person.id, person]));
  const photos = photosFor(records, personId, byId);
  if (!photos.length) {
    return (
      <div className="inset-group">
        <h3>Photos</h3>
        <p className="hint inset-copy">Photos will appear here when they are added.</p>
      </div>
    );
  }
  return (
    <div className="inset-group">
      <h3>Photos</h3>
      <div className="photo-gallery">
        {photos.map((photo) => (
          <figure key={`${photo.file}-${photo.caption}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoSrc(photo.file, base)} alt={photo.caption || ""} loading="lazy" decoding="async" />
            <figcaption>
              {photo.caption}
              {photo.year ? ` · ${photo.year}` : ""}
              {photo.sourceUrl ? (
                <>
                  {" "}
                  <a href={photo.sourceUrl} target="_blank" rel="noreferrer">
                    Source
                  </a>
                </>
              ) : null}
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
