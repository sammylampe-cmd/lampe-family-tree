"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { prefersReducedMotion, tapFeedback } from "@/lib/haptics";
import { relationTrail } from "@/lib/relations";
import type { FamilyData, Person } from "@/lib/types";

type Props = {
  person: Person;
  data: FamilyData;
  origin: DOMRect | null;
  onClose: () => void;
  onJump: (person: Person) => void;
};

type Detent = "medium" | "large";

function formatEvent(label: string, event: Person["birth"]) {
  if (!event?.date && !event?.place) return null;
  return `${label}: ${[event.date, event.place].filter(Boolean).join(" · ")}`;
}

function storyParagraphs(bio: string) {
  const sentences = bio.match(/[^.!?]+[.!?]+(?:["')\]]+)?|[^.!?]+$/g)?.map((part) => part.trim()).filter(Boolean) ?? [bio];
  const paragraphs: string[] = [];
  for (let index = 0; index < sentences.length; index += 2) {
    paragraphs.push(sentences.slice(index, index + 2).join(" "));
  }
  return paragraphs;
}

export function PersonSheet({ person, data, origin, onClose, onJump }: Props) {
  const people = new Map(data.people.map((item) => [item.id, item]));
  const [detent, setDetent] = useState<Detent>("large");
  const [drag, setDrag] = useState(0);
  const [zoom, setZoom] = useState(() => Boolean(origin) && !prefersReducedMotion());
  const dragStart = useRef<{ y: number; t: number } | null>(null);
  const trail = relationTrail(data, person.id);

  useEffect(() => {
    setDetent("large");
    setDrag(0);
  }, [person.id]);

  useEffect(() => {
    if (!zoom) return;
    const id = window.setTimeout(() => setZoom(false), 280);
    return () => window.clearTimeout(id);
  }, [zoom, person.id]);

  const relations: { label: string; person: Person }[] = [];
  for (const link of person.parentLinks) {
    const rel = people.get(link.id);
    if (!rel) continue;
    const label =
      link.type === "adoptive"
        ? rel.sex === "F"
          ? "Adoptive mother"
          : "Adoptive father"
        : link.type === "biological"
          ? rel.sex === "F"
            ? "Mother"
            : "Biological father"
          : "Parent";
    relations.push({ label, person: rel });
  }
  for (const link of person.spouseLinks) {
    const rel = people.get(link.id);
    if (!rel) continue;
    const label =
      link.type === "biological co-parent"
        ? "Biological co-parent"
        : person.spouseLinks.length > 1 && link.order === 1
          ? "First spouse"
          : person.spouseLinks.length > 1 && link.order === 2
            ? "Second spouse"
            : "Spouse";
    relations.push({ label, person: rel });
  }
  for (const id of person.childIds) {
    const rel = people.get(id);
    if (rel) relations.push({ label: "Child", person: rel });
  }
  for (const id of person.siblingIds) {
    const rel = people.get(id);
    if (rel) relations.push({ label: "Sibling", person: rel });
  }
  for (const extra of data.extraRelations.filter((rel) => rel.from === person.id || rel.to === person.id)) {
    const otherId = extra.from === person.id ? extra.to : extra.from;
    const rel = people.get(otherId);
    if (rel) relations.push({ label: extra.label, person: rel });
  }

  function onGrabPointerDown(event: React.PointerEvent) {
    dragStart.current = { y: event.clientY, t: performance.now() };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onGrabPointerMove(event: React.PointerEvent) {
    if (!dragStart.current) return;
    setDrag(event.clientY - dragStart.current.y);
  }

  function onGrabPointerUp(event: React.PointerEvent) {
    if (!dragStart.current) return;
    const dy = event.clientY - dragStart.current.y;
    const dt = Math.max(16, performance.now() - dragStart.current.t);
    const velocity = dy / dt;
    dragStart.current = null;
    setDrag(0);
    if (velocity > 0.7 || dy > 140) {
      if (detent === "large" && dy < 220 && velocity < 1.1) setDetent("medium");
      else onClose();
      return;
    }
    if (velocity < -0.45 || dy < -80) setDetent("large");
  }

  const sheetStyle = {
    transform: `translate3d(0, ${Math.max(0, drag)}px, 0)`,
    ["--sheet-origin-x" as string]: origin ? `${origin.left + origin.width / 2}px` : "50%",
    ["--sheet-origin-y" as string]: origin ? `${origin.top + origin.height / 2}px` : "80%",
  };

  return (
    <>
      <button className="sheet-backdrop" aria-label="Close" onClick={onClose} type="button" />
      <section
        className={`sheet detent-${detent} ${zoom ? "zooming" : ""}`}
        style={sheetStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="person-name"
      >
        <div
          className="grabber-hit"
          onPointerDown={onGrabPointerDown}
          onPointerMove={onGrabPointerMove}
          onPointerUp={onGrabPointerUp}
          onPointerCancel={onGrabPointerUp}
        >
          <div className="grabber" />
        </div>
        <div className="sheet-hero">
          <Avatar person={person} large />
          <div>
            <h2 id="person-name" className={person.nameUnknown ? "unknown" : undefined}>{person.displayName}</h2>
            <div className={`badge ${person.confidence}`}>{person.confidence}</div>
          </div>
        </div>

        {trail.length > 1 && (
          <nav className="breadcrumbs" aria-label="Relationship path">
            {trail.map((step, index) => (
              <span key={step.id}>
                {index > 0 && <span className="crumb-sep">›</span>}
                <button
                  type="button"
                  onClick={() => {
                    const next = people.get(step.id);
                    if (next) onJump(next);
                  }}
                >
                  {step.name}
                </button>
              </span>
            ))}
          </nav>
        )}

        {person.bio && (
          <section className="story-block" aria-label="Story">
            <h3>Story</h3>
            <div className="bio">
              {storyParagraphs(person.bio).map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </section>
        )}

        {person.callout && (
          <div className="inset-group">
            <p className="story inset-copy">{person.callout}</p>
            {(person.calloutLinks ?? []).map((id) => {
              const linked = people.get(id);
              if (!linked) return null;
              return (
                <button key={id} className="inset-row" type="button" onClick={() => onJump(linked)}>
                  <span>{linked.displayName}</span>
                  <small>Open</small>
                </button>
              );
            })}
          </div>
        )}

        {person.living ? (
          <div className="inset-group">
            <h3>Relationship</h3>
            <p className="story inset-copy">{person.relationship || "Relationship is not recorded."}</p>
          </div>
        ) : (
          <>
            <div className="inset-group">
              <h3>Life</h3>
              <p className="story inset-copy">
                {[
                  formatEvent("Born", person.birth),
                  formatEvent("Died", person.death),
                  formatEvent("Buried", person.burial),
                ]
                  .filter(Boolean)
                  .join("\n") || "Dates and places are not recorded."}
              </p>
            </div>
            {person.relationship && (
              <div className="inset-group">
                <h3>Relationship</h3>
                <p className="story inset-copy">{person.relationship}</p>
              </div>
            )}
            {person.story && person.story !== person.bio && (
              <div className="inset-group">
                <h3>Notes</h3>
                <p className="story inset-copy">{person.story}</p>
              </div>
            )}
            {person.immigration && (
              <div className="inset-group">
                <h3>Immigration</h3>
                <p className="story inset-copy">{person.immigration}</p>
              </div>
            )}
          </>
        )}

        <div className="inset-group">
          <h3>Family</h3>
          {relations.length === 0 ? (
            <p className="hint inset-copy">No relatives are listed.</p>
          ) : (
            relations.map((rel) => (
              <button
                key={`${rel.label}-${rel.person.id}`}
                className="inset-row"
                type="button"
                onClick={() => {
                  tapFeedback();
                  onJump(rel.person);
                }}
              >
                <span className={rel.person.nameUnknown ? "unknown" : undefined}>{rel.person.displayName}</span>
                <small>{rel.label}</small>
              </button>
            ))
          )}
        </div>

        {person.sourceRefs.length > 0 && (
          <div className="inset-group">
            <h3>Sources</h3>
            {person.sourceRefs.map((source) => (
              <div key={`${source.label}-${source.url ?? ""}`} className="inset-row source-row">
                <strong>{source.label}</strong>
                {source.url && (
                  <a href={source.url} target="_blank" rel="noreferrer">
                    {source.url}
                  </a>
                )}
              </div>
            ))}
          </div>
        )}

        {person.photoCredit && (
          <div className="inset-group">
            <h3>Photo</h3>
            <p className="hint inset-copy">Credit: {person.photoCredit}</p>
          </div>
        )}
      </section>
    </>
  );
}
