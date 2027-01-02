"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Empty, Group, Icon, Page, PersonRow, Row, SearchField, useApp } from "./ui";
import { connect } from "@/lib/connection";
import { branchName, findPeople, fold, plural, store } from "@/lib/format";
import { useBackClose } from "@/lib/nav";
import type { Person } from "@/lib/types";

const KEY = "family-recents";
const SIDES = [["sammy", "Sammy’s side"], ["frasier", "Frasier’s side"]] as const;
const sideOf = (l: Person[]) => (l.every((p) => p.side === "both") ? "" : l.filter((p) => p.side === "sammy").length > l.length / 2 ? "sammy" : "frasier");

export function SearchView({ onBranch }: { onBranch: (b: string) => void }) {
  const { data, people, me, open, related, showPlace, print, fix, pickMe, focus } = useApp();
  const [q, setQ] = useState("");
  const [recents, setRecents] = useState<string[]>([]);
  const [limit, setLimit] = useState(30);
  const [browse, setBrowse] = useState<string | null>(null);
  const body = useRef<HTMLDivElement>(null);
  const spot = useRef(0);
  useLayoutEffect(() => { if (!browse && spot.current) body.current?.closest(".page")?.scrollTo({ top: spot.current }); }, [browse]);
  useBackClose(() => setBrowse(null), Boolean(browse), true);

  useEffect(() => {
    try { const r = JSON.parse(store(KEY) ?? "[]"); if (Array.isArray(r)) setRecents(r.filter((id) => people.has(id))); } catch { /* ignore */ }
    const on = (e: Event) => { if ((e as CustomEvent).detail === "search") setBrowse(null); };
    window.addEventListener("family-reselect", on);
    return () => window.removeEventListener("family-reselect", on);
  }, [people]);
  const save = (r: string[]) => { setRecents(r); store(KEY, JSON.stringify(r)); };
  const pick = (p: Person) => { save([p.id, ...recents.filter((id) => id !== p.id)].slice(0, 5)); open(p); };

  const index = useMemo(() => data.people.map((p) => ({ p, hay: fold([p.relationship, p.bio, p.story, p.immigration, p.birth?.place, p.death?.place, p.branch].filter(Boolean).join(" ")) })), [data]);
  const branches = useMemo(() => {
    const m = new Map<string, Person[]>();
    for (const p of data.people) if (p.branch && !p.hideFromTree) m.set(p.branch, [...(m.get(p.branch) ?? []), p]);
    return [...m].filter(([, l]) => l.length > 1).sort((a, b) => b[1].length - a[1].length);
  }, [data]);

  const query = fold(q);
  const res = useMemo(() => {
    if (!query) return null;
    // Closer relatives come first.
    const names = findPeople(data.people, query, me && query.length > 1 ? (p) => { const c = connect(data, me.id, p.id); return c.kind === "self" ? -1 : c.kind === "none" ? 1 : Math.min(1.2, (c.path.length - 2) * 0.15 + (c.kind === "distant" ? 0.5 : 0)); } : undefined);
    const hit = new Set(names.map((p) => p.id));
    const mentions = query.length > 2 ? index.filter((e) => !hit.has(e.p.id) && e.hay.includes(query)).map((e) => e.p) : [];
    const snip = new Map<string, string>();
    for (const p of mentions.slice(0, 12)) {
      const text = [p.relationship, p.bio, p.birth?.place, p.death?.place, p.immigration, p.story].filter(Boolean).join(" · ");
      const i = text.toLowerCase().indexOf(q.trim().toLowerCase());
      if (i >= 0) snip.set(p.id, (i > 30 ? `…${text.slice(i - 28).replace(/^\S*\s/, "")}` : text).slice(0, 160));
    }
    return { names, mentions, snip, places: query.length > 1 ? data.places.filter((pl) => fold(`${pl.label} ${pl.region}`).includes(query)).slice(0, 4) : [] };
  }, [q, query, data, index, me]);

  const near = me ? [...new Set([...me.spouseIds, ...me.parentIds, ...me.childIds, ...me.siblingIds])].map((id) => people.get(id)).filter((p): p is Person => Boolean(p)) : [];

  if (browse) {
    const members = branches.find(([b]) => b === browse)?.[1] ?? [];
    const gens = [...new Set(members.map((p) => p.generation))].sort((a, b) => b - a);
    return (
      <Page key={browse} title={branchName(browse)} sub={`${plural(members.length, "person", "people")} · ${plural(gens.length, "generation")}`} onBack={() => setBrowse(null)}>
        <button type="button" className="btn tinted block" onClick={() => { setBrowse(null); onBranch(browse); }}><Icon name="tree" size={20} />Show on Tree</button>
        {gens.map((g, i) => {
          const list = members.filter((p) => p.generation === g).sort((a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999));
          const years = list.map((p) => p.birthYear).filter((y): y is number => Boolean(y));
          const span = years.length ? (years[0] === years[years.length - 1] ? `Born ${years[0]}` : `Born ${years[0]}–${years[years.length - 1]}`) : i === 0 ? "Earliest generation" : i === gens.length - 1 && list.every((p) => p.living) ? "Youngest generation" : "Next generation";
          return <Group key={g} title={span}>{list.map((p) => <PersonRow key={p.id} person={p} onPick={pick} />)}</Group>;
        })}
      </Page>
    );
  }

  const places = res && res.places.length > 0 && <Group title="Places">{res.places.map((pl) => <Row key={pl.id} icon="pin" tint="#ff3b30" title={pl.label} sub={pl.region !== pl.label ? pl.region : undefined} onClick={() => showPlace(pl.id)} />)}</Group>;
  const tools: [string, string, string, () => void][] = [
    ["person", me ? "My family" : "Find myself", "#0a84ff", () => (me ? focus(me) : pickMe())],
    ["link", "Relationships", "#5856d6", () => related()],
    ["print", "Print a tree", "#8e8e93", () => print()],
    ["edit", "Suggest a fix", "#f08c00", () => fix()],
  ];

  return (
    <Page title="Search" sticky={<SearchField value={q} onChange={(v) => { setQ(v); setLimit(30); }} placeholder="Names, places, or stories" onEnter={() => { if (res?.names.length === 1) pick(res.names[0]); }} />}>
      <div ref={body} onTouchMove={() => { if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur(); }}>
        {res ? (
          !res.names.length && !res.mentions.length && !res.places.length ? (
            <Empty icon="search" title={`No results for “${q.trim()}”`} text="Check the spelling or try a maiden name.">
              <button type="button" className="btn tinted small" onClick={() => fix()}>Tell us who’s missing</button>
            </Empty>
          ) : (
            <>
              {!res.names.length && places}
              {res.names.length > 0 && (
                <Group title={plural(res.names.length, "person", "people")}>
                  {res.names.slice(0, limit).map((p) => <PersonRow key={p.id} person={p} onPick={pick} />)}
                  {res.names.length > limit && <button type="button" className="row tint" onClick={() => setLimit(limit + 50)}>Show more</button>}
                </Group>
              )}
              {res.names.length > 0 && places}
              {res.mentions.length > 0 && <Group title="Mentioned in stories">{res.mentions.slice(0, 12).map((p) => <PersonRow key={p.id} person={p} sub={res.snip.get(p.id)} onPick={pick} />)}</Group>}
            </>
          )
        ) : (
          <>
            <div className="tools">
              {tools.map(([icon, label, tint, fn]) => <button key={label} type="button" onClick={fn}><span className="row-icon" style={{ background: tint }}><Icon name={icon} size={18} /></span>{label}</button>)}
            </div>
            {recents.length > 0 && (
              <section className="section">
                <div className="section-head"><h3 className="section-title">Recent</h3><button type="button" className="link" onClick={() => save([])}>Clear</button></div>
                <div className="group">{recents.map((id) => <PersonRow key={id} person={people.get(id)!} onPick={pick} />)}</div>
              </section>
            )}
            {near.length > 0 && <Group title="Your close family">{near.map((p) => <PersonRow key={p.id} person={p} onPick={pick} />)}</Group>}
            {(me?.side === "frasier" ? [...SIDES].reverse() : SIDES).map(([side, title]) => (
              <Group key={side} title={title}>
                {branches.filter(([, l]) => sideOf(l) === side).map(([b, l]) => (
                  <button key={b} type="button" className="row" onClick={() => { spot.current = body.current?.closest(".page")?.scrollTop ?? 0; setBrowse(b); }}>
                    <i className={`swatch ${side}`} />
                    <span className="row-text"><span className="row-title">{branchName(b)}</span></span>
                    <span className="row-value">{l.length}</span>
                    <Icon name="next" size={16} />
                  </button>
                ))}
              </Group>
            ))}
          </>
        )}
      </div>
    </Page>
  );
}
