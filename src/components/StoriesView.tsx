"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar, Chips, Empty, Group, Icon, Page, PersonRow, Photo, Sheet, useApp, usePhotos } from "./ui";
import { BASE_PATH } from "@/lib/base-path";
import { branchName, curly, lifespan, lineage, nicePlace } from "@/lib/format";
import { casualName } from "@/lib/kinship";
import { tapFeedback } from "@/lib/haptics";
import { avatarSrc, photoSrc, storyPhoto, type PhotoRecord } from "@/lib/photos";
import type { Person } from "@/lib/types";

type F = "all" | "mine" | "sammy" | "frasier" | "direct" | "journey" | "photo";
const FILTERS: [F, string][] = [["all", "All"], ["direct", "Direct line"], ["photo", "With photos"], ["sammy", "Sammy’s side"], ["frasier", "Frasier’s side"], ["journey", "Immigrants"]];

// Portraits large enough to fill the lead card.
const FEATURED = ["I871", "I263", "I188", "I146", "I491", "I842", "I536", "I206", "I84", "I36", "I886", "I241", "I478", "I559"];

const rank = (ph: PhotoRecord | null) => (!ph ? 3 : ph.kind === "portrait" ? 0 : ph.kind === "group" ? 1 : 2);

function era(p: Person): [number, string] {
  if (p.living) return [3000, "Living relatives"];
  const y = p.birthYear ?? (p.deathYear ? p.deathYear - 65 : 2040 - p.generation * 28);
  if (y < 1875) return [1800, "Born before 1875"];
  if (y >= 1950) return [1950, "Born 1950 or later"];
  const start = Math.floor(y / 25) * 25;
  return [start, `Born ${start}–${start + 24}`];
}

export function StoriesView() {
  const { data, people, me, open } = useApp();
  const line = useMemo(() => (me ? lineage(people, me.id) : null), [people, me]);
  const photos = usePhotos();
  const [f, setF] = useState<F>("all");
  const [limit, setLimit] = useState(24);
  const [feature, setFeature] = useState(0);
  const [callout, setCallout] = useState(false);
  useEffect(() => setFeature(Math.floor(Date.now() / 864e5)), []);

  const all = useMemo(() => data.people.filter((p) => p.bio).map((p) => ({ p, photo: storyPhoto(photos, p.id), era: era(p) }))
    .sort((a, b) => a.era[0] - b.era[0] || rank(a.photo) - rank(b.photo) || (a.p.birthYear ?? 9999) - (b.p.birthYear ?? 9999) || a.p.displayName.localeCompare(b.p.displayName)), [data, photos]);
  const mine = line ? all.filter(({ p }) => line.up.has(p.id) || line.down.has(p.id)) : [];
  const cur = f === "mine" && !mine.length ? "all" : f;
  const list = cur === "mine" ? mine : all.filter(({ p, photo }) => cur === "all" || (cur === "photo" ? Boolean(photo) : cur === "direct" ? p.directLine : cur === "journey" ? Boolean(p.immigration) : p.side === cur || p.side === "both"));
  const best = FEATURED.map((id) => all.find((s) => s.p.id === id && s.photo?.kind === "portrait")).filter((s) => s !== undefined);
  const top = best.length && cur === "all" ? best[feature % best.length] : null;
  const faces = (mine.length ? mine : all.filter(({ p }) => p.directLine)).filter(({ p, photo }) => photo?.kind === "portrait" && !p.living && p.id !== top?.p.id).sort((a, b) => (b.p.birthYear ?? 0) - (a.p.birthYear ?? 0));
  const go = (p: Person) => { tapFeedback(); open(p); };
  const meta = (p: Person) => [lifespan(p), nicePlace(p.birth?.place).split(",")[0]].filter(Boolean).join(" · ");
  const lead = (p: Person) => curly((cur === "journey" && p.immigration) || p.bio || "");

  const sentinel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => { if (e[0].isIntersecting) setLimit((l) => l + 24); }, { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [limit, cur]);

  const groups: [string, typeof all][] = [];
  for (const s of list.slice(0, limit)) {
    const g = groups[groups.length - 1];
    if (g?.[0] === s.era[1]) g[1].push(s); else groups.push([s.era[1], [s]]);
  }

  return (
    <Page title="Stories" sub={`${all.length} lives from across the family`} sticky={<Chips label="Filter stories" value={cur} options={mine.length ? [FILTERS[0], ["mine", "My ancestors"], ...FILTERS.slice(1)] : FILTERS} onChange={(v) => { setF(v); setLimit(24); document.querySelector(".layer.active .page")?.scrollTo({ top: 0 }); }} />}>
      {top && (
        <button type="button" className="feature" onClick={() => go(top.p)}>
          <Photo key={top.p.id} src={photoSrc(top.photo!.file, BASE_PATH)} alt="" />
          <span className="feature-text"><small>Story of the day</small><strong>{casualName(top.p)}</strong><span>{meta(top.p)}</span><em>{curly(top.p.bio ?? "")}</em></span>
        </button>
      )}
      {cur === "all" && faces.length > 2 && (
        <section className="section">
          <h2 className="shelf-title">{mine.length ? "Your ancestors" : "People in the direct line"}</h2>
          <div className="shelf">{faces.map(({ p }) => <button key={p.id} type="button" onClick={() => go(p)}><Avatar person={p} size={68} /><span>{p.shortName}</span><small>{p.birthYear ? `b. ${p.birthYear}` : p.surname}</small></button>)}</div>
        </section>
      )}
      {cur === "all" && (
        <button type="button" className="callout" onClick={() => setCallout(true)}>
          <span className="stack"><Icon name="heart" size={18} />Family history</span>
          <strong>{data.callout.title}</strong><span className="callout-text">{data.callout.summary}</span><span className="callout-go">Read the story<Icon name="next" size={14} /></span>
        </button>
      )}
      {!list.length && <Empty icon="book" title="No stories here yet" text="Try another filter." />}
      {groups.map(([label, items]) => (
        <section key={label} className="section">
          <h2 className="shelf-title">{label}</h2>
          <div className="stories">
            {items.map(({ p, photo }) => (
              <button key={p.id} type="button" className={`story ${photo ? "has-photo" : ""}`} onClick={() => go(p)}>
                {photo ? <>
                  <Photo className={`story-photo ${photo.kind}`} src={avatarSrc(photo, BASE_PATH)} alt="" />
                  <span className="story-body"><strong className="row-title">{curly(p.displayName)}</strong><span className="row-sub">{meta(p) || branchName(p.branch)}</span><span className="story-text">{lead(p)}</span></span>
                </> : <>
                  <span className="story-head"><Avatar person={p} size={36} /><span className="row-text"><strong className="row-title">{curly(p.displayName)}</strong><span className="row-sub">{meta(p) || branchName(p.branch)}</span></span></span>
                  <span className="story-text">{lead(p)}</span>
                </>}
              </button>
            ))}
          </div>
        </section>
      ))}
      {list.length > limit && <button ref={sentinel} type="button" className="btn tinted block" onClick={() => setLimit(limit + 40)}>Show more stories</button>}
      {callout && createPortal(
        <Sheet title="Family Story" hideTitle onClose={() => setCallout(false)}>
          <h2 className="sheet-h">{data.callout.title}</h2>
          <p className="prose-p">{data.callout.summary}</p>
          {data.callout.marriages.map((m) => (
            <Group key={m.familyId} title={m.note.match(/\d{4}/) ? `Married ${m.note.match(/\d{4}/)![0]}` : "Married"}>{[m.husband, m.wife].map((id) => people.get(id) && <PersonRow key={id} person={people.get(id)!} onPick={(p) => { setCallout(false); open(p); }} />)}</Group>
          ))}
        </Sheet>, document.body)}
    </Page>
  );
}
