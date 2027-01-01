"use client";

import { useMemo } from "react";
import { VirtualList } from "./VirtualList";
import { canShowPhotos } from "./Avatar";
import { tapFeedback } from "@/lib/haptics";
import { usePhotoManifest } from "@/lib/photo-store";
import { storyPhoto, storySrc } from "@/lib/photos";
import type { FamilyData, Person } from "@/lib/types";

type StoryItem =
  | { kind: "marriages"; title: string; summary: string }
  | { kind: "person"; person: Person };

function storyTitle(item: StoryItem) {
  return item.kind === "person" ? item.person.displayName : item.title;
}

function StoryPerson({
  person,
  photos,
  people,
  photoBase,
  onOpen,
}: {
  person: Person;
  photos: ReturnType<typeof usePhotoManifest>;
  people: Map<string, Person>;
  photoBase: string;
  onOpen: (person: Person) => void;
}) {
  const photo = canShowPhotos(person) ? storyPhoto(photos, person.id, people) : null;
  return (
    <button
      className="result story-result"
      type="button"
      onClick={() => {
        tapFeedback();
        onOpen(person);
      }}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img className="story-photo" src={storySrc(photo, photoBase)} alt="" loading="lazy" decoding="async" />
      ) : null}
      <span className="story-copy">
        <strong className={person.nameUnknown ? "unknown" : undefined}>{person.displayName}</strong>
        <div className="hint">{person.bio}</div>
      </span>
    </button>
  );
}

export function StoriesView({
  data,
  onOpen,
  onOpenMarriages,
  onScroll,
  photoBase = "",
}: {
  data: FamilyData;
  onOpen: (person: Person) => void;
  onOpenMarriages: () => void;
  onScroll?: (top: number) => void;
  photoBase?: string;
}) {
  const photos = usePhotoManifest(`${photoBase}/photos/manifest.json`);
  const people = useMemo(() => new Map(data.people.map((person) => [person.id, person])), [data.people]);
  const stories = useMemo(() => {
    const items: StoryItem[] = [
      { kind: "marriages", title: data.callout.title, summary: data.callout.summary },
      ...data.people.filter((person) => person.bio).map((person) => ({ kind: "person" as const, person })),
    ];
    return items.sort((a, b) => storyTitle(a).localeCompare(storyTitle(b)));
  }, [data]);

  return (
    <div className="panel search-panel" onScroll={(event) => onScroll?.(event.currentTarget.scrollTop)}>
      <p className="hint">{stories.length} {stories.length === 1 ? "story" : "stories"}.</p>
      <VirtualList
        items={stories}
        rowHeight={112}
        height={Math.max(280, (typeof window === "undefined" ? 640 : window.innerHeight) - 250)}
        empty={
          <div className="empty-state">
            <strong>No stories yet</strong>
            <p>Stories appear here for people who have one.</p>
          </div>
        }
        onScroll={onScroll}
        render={(item) =>
          item.kind === "marriages" ? (
            <button
              className="result story-result"
              type="button"
              onClick={() => {
                tapFeedback();
                onOpenMarriages();
              }}
            >
              <strong>{item.title}</strong>
              <div className="hint">{item.summary}</div>
            </button>
          ) : (
            <StoryPerson
              person={item.person}
              photos={photos}
              people={people}
              photoBase={photoBase}
              onOpen={onOpen}
            />
          )
        }
      />
    </div>
  );
}
