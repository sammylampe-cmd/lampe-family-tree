"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Avatar } from "./Avatar";
import { BASE_PATH } from "@/lib/base-path";
import { PhotoGallery } from "./PhotoGallery";
import { prefersReducedMotion, tapFeedback } from "@/lib/haptics";
import { FRASIER_ID, SAMMY_ID, relationToAnchor } from "@/lib/kinship";
import { usePhotoManifest } from "@/lib/photo-store";
import { relationTrail } from "@/lib/relations";
import { rubberBand, springTo } from "@/lib/sheet-motion";
import type { FamilyData, Person } from "@/lib/types";

type Props = {
  person: Person;
  data: FamilyData;
  origin: DOMRect | null;
  onClose: () => void;
  onJump: (person: Person) => void;
  onFocus?: (person: Person) => void;
  onRelated?: (person: Person) => void;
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

export function PersonSheet({ person, data, origin, onClose, onJump, onFocus, onRelated }: Props) {
  const photoBase = BASE_PATH;
  const people = new Map(data.people.map((item) => [item.id, item]));
  const minor = person.living && person.generation === 1;
  const [detent, setDetent] = useState<Detent>("large");
  const sheetRef = useRef<HTMLElement>(null);
  const backdropRef = useRef<HTMLButtonElement>(null);
  const offset = useRef(0);
  const detentRef = useRef<Detent>("large");
  const stopSpring = useRef<(() => void) | null>(null);
  const dragStart = useRef<{ y: number; t: number; base: number } | null>(null);
  const samples = useRef<{ y: number; t: number }[]>([]);
  detentRef.current = detent;
  const trail = relationTrail(data, person.id);
  const [anchorId, setAnchorId] = useState(SAMMY_ID);
  const related = relationToAnchor(data, person.id, anchorId);
  const photos = usePhotoManifest(`${photoBase}/photos/manifest.json`);

  useEffect(() => {
    setDetent("large");
    detentRef.current = "large";
  }, [person.id, person.photoCredit]);

  function mediumOffset() {
    const sheet = sheetRef.current;
    if (!sheet) return 0;
    const medium = Math.min(window.innerHeight * 0.52, 520);
    return Math.max(0, sheet.offsetHeight - medium);
  }

  const applyOffset = useCallback((next: number) => {
    offset.current = next;
    const sheet = sheetRef.current;
    if (!sheet) return;
    const shift = window.innerWidth >= 900 ? "translateX(-50%) " : "";
    sheet.style.transform = `${shift}translate3d(0, ${next}px, 0)`;
    const backdrop = backdropRef.current;
    if (backdrop) {
      const travel = Math.max(sheet.offsetHeight, 1);
      backdrop.style.opacity = String(Math.max(0, 1 - Math.max(0, next) / travel));
    }
  }, []);

  const settle = useCallback((to: number, velocity: number, done?: () => void) => {
    stopSpring.current?.();
    stopSpring.current = springTo(offset.current, to, velocity, applyOffset, done);
  }, [applyOffset]);

  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet) return;
    const hero = sheet.querySelector<HTMLElement>(".sheet-hero .avatar");
    const dest = hero?.getBoundingClientRect() ?? null;
    const start = prefersReducedMotion() ? 0 : sheet.offsetHeight;
    applyOffset(start);
    settle(0, 0);
    if (!origin || !hero || !dest || prefersReducedMotion()) return;
    const ghost = document.createElement("div");
    ghost.className = "shared-ghost";
    ghost.textContent = hero.querySelector(".avatar-fallback")?.textContent ?? "";
    ghost.style.width = `${Math.max(origin.width * 0.42, 44)}px`;
    ghost.style.height = `${Math.max(origin.width * 0.42, 44)}px`;
    const startX = origin.left + origin.width / 2 - parseFloat(ghost.style.width) / 2;
    const startY = origin.top + 8;
    ghost.style.transform = `translate3d(${startX}px, ${startY}px, 0)`;
    document.body.appendChild(ghost);
    hero.style.opacity = "0";
    const scale = dest.width / Math.max(parseFloat(ghost.style.width), 1);
    const animation = ghost.animate(
      [
        { transform: `translate3d(${startX}px, ${startY}px, 0) scale(1)` },
        { transform: `translate3d(${dest.left}px, ${dest.top}px, 0) scale(${scale})` },
      ],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
    );
    animation.onfinish = () => {
      hero.style.opacity = "1";
      ghost.remove();
    };
    return () => {
      animation.cancel();
      ghost.remove();
      hero.style.opacity = "1";
    };
    // Open motion runs once for this person.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [person.id]);

  useEffect(() => () => stopSpring.current?.(), []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      settle(sheetRef.current?.offsetHeight ?? window.innerHeight, 0, onClose);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose, settle]);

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
          : link.type === "step-parent"
            ? rel.sex === "F"
              ? "Stepmother"
              : "Stepfather"
            : "Parent";
    relations.push({ label, person: rel });
  }
  for (const [index, link] of person.spouseLinks.entries()) {
    const rel = people.get(link.id);
    if (!rel) continue;
    const family = data.families.find((item) => item.id === person.fams[index]);
    const years = [
      family?.marriageYear ? String(family.marriageYear) : null,
      family?.divorced ? `div. ${family.divorceYear ?? ""}`.trim() : null,
      !family?.divorced && rel.deathYear ? `to ${rel.deathYear}` : null,
    ].filter(Boolean);
    const role =
      link.type === "biological co-parent"
        ? "Biological co-parent"
        : person.spouseLinks.length > 1 && link.order === 1
          ? "First spouse"
          : person.spouseLinks.length > 1 && link.order === 2
            ? "Second spouse"
            : "Spouse";
    relations.push({ label: years.length ? `${role} · ${years.join(" · ")}` : role, person: rel });
  }
  for (const link of person.childLinks) {
    const rel = people.get(link.id);
    if (!rel) continue;
    const label =
      link.type === "adoptive"
        ? rel.sex === "M"
          ? "Adopted son"
          : rel.sex === "F"
            ? "Adopted daughter"
            : "Adopted child"
        : "Child";
    relations.push({ label, person: rel });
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
    stopSpring.current?.();
    const now = performance.now();
    dragStart.current = { y: event.clientY, t: now, base: offset.current };
    samples.current = [{ y: event.clientY, t: now }];
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onGrabPointerMove(event: React.PointerEvent) {
    if (!dragStart.current) return;
    const raw = dragStart.current.base + (event.clientY - dragStart.current.y);
    const medium = mediumOffset();
    let next = raw;
    if (raw < 0) next = rubberBand(raw);
    else if (detentRef.current === "medium" && raw > medium + 40) next = medium + rubberBand(raw - medium, 180);
    applyOffset(next);
    const now = performance.now();
    samples.current.push({ y: event.clientY, t: now });
    if (samples.current.length > 5) samples.current.shift();
  }

  function onGrabPointerUp(event: React.PointerEvent) {
    if (!dragStart.current) return;
    const dy = event.clientY - dragStart.current.y;
    dragStart.current = null;
    const recent = samples.current;
    const first = recent[0];
    const last = recent[recent.length - 1] ?? { y: event.clientY, t: performance.now() };
    const velocity = first ? ((last.y - first.y) / Math.max(16, last.t - first.t)) * 1000 : 0;
    const medium = mediumOffset();
    const sheet = sheetRef.current;
    const dismissAt = (sheet?.offsetHeight ?? 640) * 0.92;
    const projected = offset.current + velocity * 0.18;

    if (velocity > 900 || dy > 120 || projected > dismissAt || (detentRef.current === "medium" && (dy > 72 || velocity > 640))) {
      settle(sheet?.offsetHeight ?? window.innerHeight, velocity, onClose);
      return;
    }
    if (detentRef.current === "large" && (velocity > 420 || dy > 72 || projected > medium * 0.45)) {
      setDetent("medium");
      detentRef.current = "medium";
      settle(medium, velocity);
      return;
    }
    if (velocity < -380 || dy < -64 || projected < medium * 0.55) {
      setDetent("large");
      detentRef.current = "large";
      settle(0, velocity);
      return;
    }
    settle(detentRef.current === "medium" ? medium : 0, velocity);
  }

  return (
    <>
      <button
        ref={backdropRef}
        className="sheet-backdrop"
        aria-label="Close"
        onClick={() => settle(sheetRef.current?.offsetHeight ?? window.innerHeight, 0, onClose)}
        type="button"
      />
      <section
        ref={sheetRef}
        className={`sheet sheet-physics detent-${detent}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="person-name"
      >
        <div className="sheet-top">
          <div
            className="grabber-hit"
            onPointerDown={onGrabPointerDown}
            onPointerMove={onGrabPointerMove}
            onPointerUp={onGrabPointerUp}
            onPointerCancel={onGrabPointerUp}
          >
            <div className="grabber" />
          </div>
          <button
            type="button"
            className="sheet-close"
            aria-label="Close"
            onClick={() => settle(sheetRef.current?.offsetHeight ?? window.innerHeight, 0, onClose)}
          >
            ×
          </button>
        </div>
        <div className="sheet-hero">
          <Avatar person={person} large />
          <div>
            <h2 id="person-name" className={person.nameUnknown ? "unknown" : undefined}>{person.profileName}</h2>
            {!minor && <div className={`badge ${person.confidence}`}>{person.confidence}</div>}
          </div>
        </div>
        {onFocus && (
          <button className="focus-person" type="button" onClick={() => onFocus(person)}>
            Focus
          </button>
        )}

        <div className="inset-group related-line">
          <h3>How is this person related to me?</h3>
          <div className="segmented related-toggle" role="tablist" aria-label="Related to">
            <button type="button" className={anchorId === SAMMY_ID ? "active" : ""} onClick={() => setAnchorId(SAMMY_ID)}>
              Sammy
            </button>
            <button type="button" className={anchorId === FRASIER_ID ? "active" : ""} onClick={() => setAnchorId(FRASIER_ID)}>
              Frasier
            </button>
          </div>
          <p className="story inset-copy">{related.sentence}</p>
          {onRelated && (
            <button className="text-btn inset-copy" type="button" onClick={() => onRelated(person)}>
              How are we related
            </button>
          )}
        </div>

        {!minor && trail.length > 1 && (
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

        {!minor && person.callout && (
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

        {!minor && <div className="inset-group">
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
        </div>}

        {!minor && person.sourceRefs.length > 0 && (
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

        <PhotoGallery personId={person.id} records={photos} base={photoBase} />

      </section>
    </>
  );
}
