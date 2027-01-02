"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar, Group, Icon, PersonRow, Row, Segmented, Sheet, useApp, usePhotos, useShare } from "./ui";
import { BASE_PATH } from "@/lib/base-path";
import { connect, connectToMe, myLabel } from "@/lib/connection";
import { ageAtDeath, cap, curly, domain, familyOf, isMinor, lifespan, niceDate, nicePlace, paragraphs, safeUrl } from "@/lib/format";
import { tapFeedback } from "@/lib/haptics";
import { casualName, FRASIER_ID, SAMMY_ID } from "@/lib/kinship";
import { setMe } from "@/lib/me";
import { shareUrl, useBackClose } from "@/lib/nav";
import { avatarSrc, photoSrc, photosFor, type PhotoRecord } from "@/lib/photos";
import type { LifeEvent, Person } from "@/lib/types";

const sexed = (p: Person, m: string, f: string, n: string) => (p.sex === "M" ? m : p.sex === "F" ? f : n);

export function Viewer({ photos, start, onClose }: { photos: PhotoRecord[]; start: number; onClose: () => void }) {
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState<{ n: number; x: number; y: number } | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const pan = useRef<{ x: number; y: number; ox: number; oy: number; moved: boolean } | null>(null);
  const zoomed = useRef(false);
  zoomed.current = Boolean(zoom);
  useBackClose(onClose);
  const jump = (n: number, smooth = true) => {
    const el = track.current!;
    setZoom(null);
    el.scrollTo({ left: Math.max(0, Math.min(photos.length - 1, n)) * el.clientWidth, behavior: smooth ? "smooth" : "instant" });
  };
  useEffect(() => {
    jump(start, false);
    const onKey = (e: KeyboardEvent) => {
      const el = track.current!;
      const cur = Math.round(el.scrollLeft / el.clientWidth);
      if (e.key === "Escape") { e.stopImmediatePropagation(); closeRef.current(); }
      if (e.key === "ArrowRight") jump(cur + 1);
      if (e.key === "ArrowLeft") jump(cur - 1);
    };
    window.addEventListener("keydown", onKey, true);
    // Drag the photo down to put it away.
    const el = root.current!, tr = track.current!;
    let x0 = 0, y0 = 0, dy = 0, mode = "";
    const ts = (e: TouchEvent) => { mode = e.touches.length === 1 && !zoomed.current ? "?" : ""; x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dy = 0; };
    const tm = (e: TouchEvent) => {
      if (!mode) return;
      const dx = e.touches[0].clientX - x0; dy = e.touches[0].clientY - y0;
      if (mode === "?") {
        if (Math.hypot(dx, dy) < 10) return;
        mode = dy > Math.abs(dx) ? "drag" : "";
        if (!mode) return;
      }
      if (e.cancelable) e.preventDefault();
      const d = Math.max(0, dy);
      tr.style.transition = "none";
      tr.style.transform = `translateY(${d}px) scale(${Math.max(0.8, 1 - d / 1000)})`;
      el.style.backgroundColor = `rgba(0,0,0,${Math.max(0.4, 1 - d / 400)})`;
    };
    const te = () => {
      if (mode !== "drag") return;
      mode = "";
      if (dy > 110) return closeRef.current();
      tr.style.transition = ""; tr.style.transform = ""; el.style.backgroundColor = "";
    };
    tr.addEventListener("touchstart", ts, { passive: true });
    tr.addEventListener("touchmove", tm, { passive: false });
    tr.addEventListener("touchend", te);
    tr.addEventListener("touchcancel", te);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      tr.removeEventListener("touchstart", ts); tr.removeEventListener("touchmove", tm); tr.removeEventListener("touchend", te); tr.removeEventListener("touchcancel", te);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start]);
  const p = photos[i] ?? photos[0];
  const src = safeUrl(p.sourceUrl);
  return createPortal(
    <div className="viewer" ref={root} role="dialog" aria-modal="true" aria-label="Photo viewer">
      <div className="viewer-bar">
        <span>{photos.length > 1 ? `${i + 1} of ${photos.length}` : ""}</span>
        <button type="button" className="close-btn" aria-label="Close photo" autoFocus onClick={onClose}><Icon name="close" size={16} /></button>
      </div>
      <div className={`viewer-track ${zoom ? "zoomed" : ""}`} ref={track} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}>
        {photos.map((ph, n) => {
          const z = zoom?.n === n ? zoom : null;
          return (
            <div key={ph.file} className="viewer-slide"
              onPointerDown={(e) => { pan.current = z ? { x: e.clientX, y: e.clientY, ox: z.x, oy: z.y, moved: false } : null; }}
              onPointerMove={z ? (e) => {
                const g = pan.current;
                if (!g || !e.buttons) return;
                const r = e.currentTarget.getBoundingClientRect(), dx = e.clientX - g.x, dy = e.clientY - g.y;
                if (Math.hypot(dx, dy) > 6) g.moved = true;
                const lim = (v: number) => Math.max(0, Math.min(100, v));
                setZoom({ n, x: lim(g.ox - (dx / r.width) * 62), y: lim(g.oy - (dy / r.height) * 62) });
              } : undefined}>
              <img src={photoSrc(ph.file, BASE_PATH)} alt={ph.caption} loading={Math.abs(n - start) < 2 ? "eager" : "lazy"} draggable={false}
                style={z ? { transform: "scale(2.6)", transformOrigin: `${z.x}% ${z.y}%` } : undefined}
                onClick={(e) => {
                  if (z) return pan.current?.moved ? undefined : setZoom(null);
                  const r = e.currentTarget.getBoundingClientRect();
                  setZoom({ n, x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
                }} />
            </div>
          );
        })}
      </div>
      {photos.length > 1 && <>
        <button type="button" className="viewer-nav prev" aria-label="Previous photo" disabled={i === 0} onClick={() => jump(i - 1)}><Icon name="back" /></button>
        <button type="button" className="viewer-nav next" aria-label="Next photo" disabled={i === photos.length - 1} onClick={() => jump(i + 1)}><Icon name="next" /></button>
      </>}
      {photos.length > 1 && photos.length <= 12 && <div className="viewer-dots" aria-hidden="true">{photos.map((ph, n) => <i key={ph.file} className={n === i ? "on" : ""} />)}</div>}
      <p className="viewer-cap">
        {[curly(p.caption), p.year && !p.caption.includes(String(p.year)) ? p.year : ""].filter(Boolean).join(" · ")}
        {src && <> <a href={src} target="_blank" rel="noreferrer">Source</a></>}
      </p>
    </div>,
    document.body,
  );
}

export function Gallery({ photos }: { photos: PhotoRecord[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <div className={`gallery no-drag ${photos.length === 1 ? "one" : ""}`}>
        {photos.map((ph, n) => (
          <button key={ph.file} type="button" className={ph.kind} aria-label={ph.caption || "Open photo"} onClick={() => setOpen(n)}>
            <img src={avatarSrc(ph, BASE_PATH)} alt="" loading="lazy" decoding="async" />
          </button>
        ))}
      </div>
      {photos.length === 1 && photos[0].caption && <p className="section-foot">{curly(photos[0].caption)}</p>}
      {open !== null && <Viewer photos={photos} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

export function sortPhotos(list: PhotoRecord[]) {
  const rank = (p: PhotoRecord) => (p.kind === "portrait" ? (p.primary ? 0 : 1) : p.kind === "group" ? 2 : p.kind === "headstone" ? 4 : 3);
  return [...list].sort((a, b) => rank(a) - rank(b));
}

export function PersonSheet({ person: p, depth, back, onClose }: { person: Person; depth: number; back?: { label: string; go: () => void }; onClose: () => void }) {
  const { data, people, me, open, focus, related, pickMe, fix, print, showPlace, toast } = useApp();
  const share = useShare();
  const photos = sortPhotos(photosFor(usePhotos(), p.id));
  const [pick, setPick] = useState<{ for: string; id: string } | null>(null);
  const [face, setFace] = useState<string | null>(null);
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const isOpen = (k: string) => opened.has(`${p.id}:${k}`);
  const reveal = (k: string) => setOpened((s) => new Set(s).add(`${p.id}:${k}`));
  const motion = useRef({ depth, dir: "" });
  if (motion.current.depth !== depth) motion.current = { depth, dir: depth > motion.current.depth ? "fwd" : "bwd" };

  const key = `${me?.id}`;
  const fallback = p.side === "frasier" && p.id !== FRASIER_ID ? FRASIER_ID : p.id === SAMMY_ID ? FRASIER_ID : SAMMY_ID;
  const anchor = pick?.for === key ? pick.id : me?.id ?? fallback;
  const mine = Boolean(me && anchor === me.id);
  const rel = me && mine ? connectToMe(data, me, p.id) : connect(data, anchor, p.id);
  const anchors: [string, string][] = [[SAMMY_ID, "Sammy"], [FRASIER_ID, "Frasier"]];
  if (me && me.id !== SAMMY_ID && me.id !== FRASIER_ID) anchors.unshift([me.id, "You"]);
  const minor = isMinor(p);
  const canBeMe = p.living && !p.nameUnknown && !p.hideFromTree;
  const get = (id: string) => people.get(id);

  const groups: [string, { p: Person; sub: string }[]][] = [["Parents", []], ["Spouse", []], ["Children", []], ["Siblings", []], ["Other relatives", []]];
  const add = (g: number, id: string, ...sub: (string | false | null | undefined)[]) => { const r = get(id); if (r) groups[g][1].push({ p: r, sub: sub.filter(Boolean).join(" · ") }); };
  for (const l of p.parentLinks) {
    const r = get(l.id); if (!r) continue;
    const w = sexed(r, "father", "mother", "parent");
    add(0, l.id, l.type === "adoptive" ? `Adoptive ${w}` : l.type === "biological" ? `Biological ${w}` : l.type === "step-parent" ? `Step${w}` : cap(w), lifespan(r));
  }
  for (const l of p.spouseLinks) {
    const r = get(l.id); if (!r) continue;
    const f = familyOf(data, p.id, l.id);
    const w = sexed(r, "Husband", "Wife", "Spouse");
    add(1, l.id, l.type === "biological co-parent" ? "Co-parent" : f?.divorced ? `Former ${w.toLowerCase()}` : w, f?.marriageYear ? `married ${f.marriageYear}` : lifespan(r), f?.divorced && f.divorceYear ? `divorced ${f.divorceYear}` : "");
  }
  if (groups[1][1].length > 1) groups[1][0] = "Spouses";
  const kids = [...p.childLinks].sort((a, b) => (get(a.id)?.birthYear ?? 9999) - (get(b.id)?.birthYear ?? 9999));
  for (const l of kids) {
    const r = get(l.id); if (!r) continue;
    const w = sexed(r, "son", "daughter", "child");
    const type = r.parentLinks.find((x) => x.id === p.id)?.type ?? l.type;
    add(2, l.id, type === "adoptive" ? `Adopted ${w}` : type === "step-parent" ? `Step${w}` : cap(w), lifespan(r));
  }
  for (const id of [...p.siblingIds].sort((a, b) => (get(a)?.birthYear ?? 9999) - (get(b)?.birthYear ?? 9999))) { const r = get(id); if (r) add(3, id, sexed(r, "Brother", "Sister", "Sibling"), lifespan(r)); }
  for (const x of data.extraRelations) {
    if (x.from !== p.id && x.to !== p.id) continue;
    const other = x.from === p.id ? x.to : x.from;
    add(4, other, cap(connect(data, p.id, other).label));
  }

  const placeId = (e: LifeEvent) => (e?.place ? p.places.find((pl) => (pl.raw === e.place || e.place!.includes(pl.label)) && data.places.some((d) => d.id === pl.id))?.id : undefined);
  const facts = ([["Born", p.birth], ["Died", p.death], ["Buried", p.burial]] as [string, LifeEvent][]).filter(([, e]) => !p.living && (e?.date || e?.place));
  const bio = paragraphs(p.bio ?? "");
  const long = bio.length > 1 && (p.bio?.length ?? 0) > 520 && !isOpen("bio");
  const notes = !p.living && p.story && p.story !== p.bio ? p.story : "";
  const refs = [...p.sourceRefs].sort((a, b) => Number(Boolean(safeUrl(b.url))) - Number(Boolean(safeUrl(a.url))));
  const sources = isOpen("src") || refs.length <= 4 ? refs : refs.slice(0, 3);
  const age = ageAtDeath(p);
  const tag = me ? myLabel(data, me, p.id).replace(/, through .*$/, "") : "";
  const about = (p.relationship ?? "").split(/;\s*/).filter(Boolean).map(cap);
  const portrait = photos[0]?.kind === "portrait";
  const gallery = portrait ? photos.slice(1) : photos;
  const actions: [string, string, () => void][] = [
    ...(p.hideFromTree ? [] : [["tree", "Show in tree", () => focus(p)] as [string, string, () => void]]),
    anchor === p.id ? ["link", "How related", () => related(p.id, null)] : ["link", "How related", () => related(anchor, p.id)],
    ["edit", "Suggest a fix", () => fix(p)],
  ];
  const becomeMe = () => { tapFeedback(); const off = me?.id === p.id; setMe(off ? null : p.id); toast(off ? "View reset" : `Viewing as ${p.shortName}`); };

  return (
    <Sheet title={casualName(p)} hideTitle full routed onClose={onClose} back={back} scrollKey={p.id} depth={depth}
      action={<button type="button" className="close-btn share-btn" aria-label="Share" onClick={() => share(shareUrl({ person: p.id }), casualName(p))}><Icon name="share" size={18} /></button>}>
      <div key={p.id} className={`profile ${motion.current.dir}`}>
        <header className="hero">
          {portrait ? <button type="button" className="hero-photo" aria-label="Open photo" onClick={() => setFace(p.id)}><Avatar person={p} size={112} /></button> : <Avatar person={p} size={96} />}
          {face === p.id && <Viewer photos={photos} start={0} onClose={() => setFace(null)} />}
          <h1 id="person-name">{curly(p.profileName)}</h1>
          <p className="hero-sub">{[lifespan(p), age && `${age.exact ? "Age" : "About age"} ${age.age}`].filter(Boolean).join(" · ")}</p>
          {((tag && !tag.startsWith("Related through")) || (!minor && p.confidence !== "Confirmed")) && (
            <div className="tags">
              {tag && !tag.startsWith("Related through") && <button type="button" className="tag" onClick={() => document.getElementById("how-related")?.scrollIntoView({ behavior: "smooth", block: "center" })}>{tag}</button>}
              {!minor && p.confidence !== "Confirmed" && <span className="badge">{p.confidence} connection</span>}
            </div>
          )}
        </header>
        <div className="actions">
          {actions.map(([icon, label, fn]) => <button key={label} type="button" onClick={fn}><Icon name={icon} /><span>{label}</span></button>)}
        </div>

        {canBeMe && !me && (
          <button type="button" className="is-me" onClick={becomeMe}>
            <span className="menu-anon"><Icon name="person" size={20} /></span>
            <span className="row-text"><b>This is me</b><small>See how everyone is related to you</small></span>
            <Icon name="next" size={16} />
          </button>
        )}

        {bio.length > 0 && (
          <Group title="Story">
            <div className={`pad prose ${long ? "clipped" : ""}`}>
              {(long ? bio.slice(0, 2) : bio).map((t, i) => <p key={i}>{curly(t)}</p>)}
            </div>
            {long && <button type="button" className="row tint more" onClick={() => reveal("bio")}>Read more<Icon name="down" size={16} /></button>}
          </Group>
        )}

        {gallery.length > 0 && <section className="section"><h3 className="section-title">{gallery.every((g) => g.kind === "document") ? "Records" : gallery.length === 1 ? "Photo" : "Photos"}</h3><Gallery photos={gallery} /></section>}

        {facts.length > 0 && (
          <Group title="Life">
            {facts.map(([label, e]) => {
              const id = placeId(e);
              const body = <><span className="fact-label">{label}</span><span className="row-text">{e!.date && <span className="row-title">{niceDate(e!.date)}</span>}{e!.place && <span className={e!.date ? "row-sub wrap" : "row-title"}>{nicePlace(e!.place)}</span>}</span></>;
              return id
                ? <button key={label} type="button" className="row" onClick={() => showPlace(id)} aria-label={`${label} ${niceDate(e!.date)} ${e!.place}. Show on map`}>{body}<span className="tint"><Icon name="pin" size={18} /></span></button>
                : <div key={label} className="row">{body}</div>;
            })}
          </Group>
        )}

        {!minor && p.callout && (
          <Group title="Namesakes">
            <p className="pad">{p.callout}</p>
            {(p.calloutLinks ?? []).map((id) => get(id) && <PersonRow key={id} person={get(id)!} />)}
          </Group>
        )}

        <Group title="Relationship" id="how-related">
          <div className="pad">
            <Segmented label="Related to" value={anchor} options={anchors} onChange={(id) => setPick({ for: key, id })} />
            <p className="rel-text">{rel.kind === "self" && mine ? `Choose ${anchors.filter(([id]) => id !== p.id).map(([, n]) => n).join(" or ")} to see how you’re related.` : rel.sentence}</p>
            {!minor && rel.kind !== "none" && rel.path.length > 2 && (
              <ol className="path no-drag">
                {rel.path.map((s, i) => {
                  const r = get(s.id);
                  return r && (
                    <li key={s.id + i}>
                      <button type="button" disabled={r.id === p.id} onClick={() => open(r)}><Avatar person={r} size={34} /><span>{r.id === me?.id ? "You" : r.shortName}</span></button>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
          {!me && <button type="button" className="row tint" onClick={pickMe}>How am I related to {p.nameUnknown ? "this person" : p.shortName}?</button>}
        </Group>

        {!minor && groups.map(([title, list]) => list.length > 0 && (
          <Group key={title} title={list.length > 2 ? `${title} · ${list.length}` : title}>
            {(isOpen(title) || list.length <= 6 ? list : list.slice(0, 5)).map((r, i) => <PersonRow key={r.p.id + i} person={r.p} sub={r.sub} />)}
            {list.length > 6 && !isOpen(title) && <button type="button" className="row tint" onClick={() => reveal(title)}>Show {list.length - 5} more</button>}
          </Group>
        ))}

        {!p.living && p.immigration && <Group title="Immigration"><div className="pad prose">{paragraphs(p.immigration).map((t, i) => <p key={i}>{t}</p>)}</div></Group>}

        {about.length > 0 && (
          <Group title="Family notes">
            <ul className="about">{about.map((t, i) => <li key={i}>{t}</li>)}</ul>
          </Group>
        )}

        {notes && (
          <Group title="Research notes">
            {isOpen("notes") || !bio.length ? <div className="pad prose small">{paragraphs(notes).map((t, i) => <p key={i}>{t}</p>)}</div>
              : <button type="button" className="row tint more" onClick={() => reveal("notes")}>Show notes<Icon name="down" size={16} /></button>}
          </Group>
        )}

        {!minor && sources.length > 0 && (
          <Group title="Sources">
            <div className="sources">
              {sources.map((s, i) => { const u = safeUrl(s.url); return <Row key={i} title={s.label} sub={u ? domain(u) : undefined} href={u ?? undefined} />; })}
              {sources.length < p.sourceRefs.length && <button type="button" className="row tint" onClick={() => reveal("src")}>Show all {p.sourceRefs.length}</button>}
            </div>
          </Group>
        )}

        {((canBeMe && me) || !p.hideFromTree) && <Group>
          {canBeMe && me && <Row icon={me.id === p.id ? "check" : "person"} title={me.id === p.id ? "This is you" : "This is me"} sub={me.id === p.id ? "Tap to stop viewing as this person" : "See the tree from this person’s view"} onClick={becomeMe} />}
          {!p.hideFromTree && <Row icon="print" tint="#8e8e93" title="Print this family line" onClick={() => print(p)} />}
        </Group>}
      </div>
    </Sheet>
  );
}
