"use client";

import { useMemo } from "react";
import { VirtualList } from "./VirtualList";
import { tapFeedback } from "@/lib/haptics";
import type { FamilyData, Person } from "@/lib/types";

type StoryItem =
  | { kind: "marriages"; title: string; summary: string }
  | { kind: "person"; person: Person };

function storyTitle(item: StoryItem) {
  return item.kind === "person" ? item.person.displayName : item.title;
}

export function StoriesView({
  data,
  onOpen,
  onOpenMarriages,
  onScroll,
}: {
  data: FamilyData;
  onOpen: (person: Person) => void;
  onOpenMarriages: () => void;
  onScroll?: (top: number) => void;
}) {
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
            <button
              className="result story-result"
              type="button"
              onClick={() => {
                tapFeedback();
                onOpen(item.person);
              }}
            >
              <strong className={item.person.nameUnknown ? "unknown" : undefined}>{item.person.displayName}</strong>
              <div className="hint">{item.person.bio}</div>
            </button>
          )
        }
      />
    </div>
  );
}
