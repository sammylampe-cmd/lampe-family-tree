"use client";

import { photoSrc, photosFor, type PhotoRecord } from "@/lib/photos";

export function PhotoGallery({
  personId,
  records,
  base = "",
}: {
  personId: string;
  records: PhotoRecord[];
  base?: string;
}) {
  const photos = photosFor(records, personId);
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
