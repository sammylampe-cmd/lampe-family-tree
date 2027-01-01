"use client";

import { useMemo } from "react";
import { VirtualList } from "./VirtualList";
import { tapFeedback } from "@/lib/haptics";
import type { FamilyData, Person } from "@/lib/types";

export function StoriesView({
  data,
  onOpen,
  onScroll,
}: {
  data: FamilyData;
  onOpen: (person: Person) => void;
  onScroll?: (top: number) => void;
}) {
  const stories = useMemo(
    () => data.people.filter((person) => person.bio).sort((a, b) => a.displayName.localeCompare(b.displayName)),
    [data.people],
  );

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
        render={(person) => (
          <button
            className="result story-result"
            type="button"
            onClick={() => {
              tapFeedback();
              onOpen(person);
            }}
          >
            <strong className={person.nameUnknown ? "unknown" : undefined}>{person.displayName}</strong>
            <div className="hint">{person.bio}</div>
          </button>
        )}
      />
    </div>
  );
}
