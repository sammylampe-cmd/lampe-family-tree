"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Avatar, Chips, Empty, Group, Icon, Page, Segmented, Sheet, useApp } from "./ui";
import { ageAtDeath, cap, curly, lineage, nicePlace } from "@/lib/format";
import { tapFeedback } from "@/lib/haptics";
import { buildTimeline, type TimelineEvent } from "@/lib/timeline-events";
import type { FilterId } from "@/lib/types";

type F = FilterId | "mine";
const FILTERS: [F, string][] = [["direct", "Direct line"], ["all", "Everyone"], ["sammy", "Sammy’s side"], ["frasier", "Frasier’s side"], ["laviage", "Laviage & Nathan"]];
const KINDS: [string, string][] = [["birth", "Births"], ["marriage", "Marriages"], ["move", "Moves"], ["death", "Deaths"], ["world", "World events"]];
const kindOf = (e: TimelineEvent) => (e.kind === "world" ? "world" : e.id.startsWith("imm-") ? "move" : e.id.split("-")[0]);
const eraOf = (d: number) => Math.floor(d / 50) * 50;

export function TimelineView() {
  const { data, people, me, open } = useApp();
  const [choice, setF] = useState<F | null>(null);
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [newest, setNewest] = useState(false);
  const [options, setOptions] = useState(false);
  const [era, setEra] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const f: F = choice === "mine" && !me ? "direct" : choice ?? (me ? "mine" : "direct");

  const events = useMemo(() => {
    if (f !== "mine" || !me) return buildTimeline(data, f === "mine" ? "direct" : f, true);
    const { up, down } = lineage(people, me.id);
    return buildTimeline(data, "all", true).filter((e) => e.kind === "world" || e.personIds.some((id) => up.has(id) || down.has(id)));
  }, [data, people, f, me]);
  const decades = useMemo(() => {
    const m = new Map<number, TimelineEvent[]>();
    const list = events.filter((e) => !hidden.has(kindOf(e)));
    const family = list.filter((e) => e.kind !== "world");
    const [lo, hi] = [family[0]?.year ?? 0, family[family.length - 1]?.year ?? 0];
    for (const e of newest ? [...list].reverse() : list) {
      if (e.kind === "world" && (e.year < lo - 10 || e.year > hi + 10)) continue;
      const d = Math.floor(e.year / 10) * 10;
      m.set(d, [...(m.get(d) ?? []), e]);
    }
    return [...m];
  }, [events, hidden, newest]);
  const eras = [...new Set(decades.map(([d]) => eraOf(d)))];
  const jump = (e: number) => {
    tapFeedback();
    const d = decades.find(([x]) => eraOf(x) === e)?.[0];
    root.current?.querySelector(`[data-decade="${d}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  useEffect(() => {
    const page = root.current?.closest(".page");
    if (!page) return;
    let raf = 0;
    const track = () => {
      raf = 0;
      let at: number | null = null;
      for (const el of root.current?.querySelectorAll<HTMLElement>("[data-decade]") ?? []) {
        if (at !== null && el.getBoundingClientRect().top > 200) break;
        at = eraOf(Number(el.dataset.decade));
      }
      setEra(at);
    };
    const on = () => { if (!raf) raf = requestAnimationFrame(track); };
    track();
    page.addEventListener("scroll", on, { passive: true });
    return () => { page.removeEventListener("scroll", on); cancelAnimationFrame(raf); };
  }, [decades]);
  useEffect(() => {
    const el = strip.current?.querySelector<HTMLElement>("[aria-current]");
    if (el && strip.current) strip.current.scrollTo({ left: el.offsetLeft - strip.current.clientWidth / 2 + el.offsetWidth / 2, behavior: "smooth" });
  }, [era]);

  const describe = (e: TimelineEvent) => {
    const a = people.get(e.personIds[0])!, b = people.get(e.personIds[1]);
    const kind = e.id.split("-")[0];
    const age = kind === "death" ? ageAtDeath(a) : null;
    const what = kind === "birth" ? "Born" : kind === "death" ? `Died${age ? ` at ${age.exact ? "" : "about "}${age.age}` : ""}` : kind === "imm" ? "Immigrated" : kind === "marriage" ? "Married" : cap(e.title.slice(a.displayName.length + 1));
    const place = kind === "imm" ? "" : nicePlace(e.detail).split(",").slice(0, 2).join(",");
    return { a, kind, title: b ? (a.surname === b.surname || !a.surname || !b.surname ? `${a.shortName} & ${b.shortName} ${a.surname || b.surname}`.trim() : `${a.shortName} ${a.surname} & ${b.shortName} ${b.surname}`) : curly(a.displayName), what, place };
  };
  const toggle = (k: string) => { tapFeedback(); setHidden((h) => { const n = new Set(h); if (n.has(k)) n.delete(k); else n.add(k); return n; }); };

  return (
    <Page title="Timeline" sticky={
      <>
        <div className="tl-bar">
          <Chips label="Filter timeline" value={f} options={me ? [["mine", "My ancestors"], ...FILTERS] : FILTERS} onChange={(v) => { setF(v); root.current?.closest(".page")?.scrollTo({ top: 0 }); }} />
          <button type="button" className={`tl-opt ${hidden.size || newest ? "on" : ""}`} aria-label="Timeline options" onClick={() => setOptions(true)}><Icon name="filter" size={20} /></button>
        </div>
        {eras.length > 1 && (
          <div className="eras" ref={strip} role="group" aria-label="Jump to era">
            {eras.map((e) => <button key={e} type="button" aria-current={e === era ? "true" : undefined} onClick={() => jump(e)}>{e}–{String(e + 49).slice(2)}</button>)}
          </div>
        )}
      </>
    }>
      <div ref={root}>
        {!decades.length && <Empty icon="clock" title="No dated events" text="Try another filter.">{hidden.size > 0 && <button type="button" className="btn tinted small" onClick={() => setHidden(new Set())}>Show all events</button>}</Empty>}
        {decades.map(([d, list]) => (
          <section key={d} className="decade" data-decade={d}>
            <h2>{d}s</h2>
            <ol className="tl">
              {list.map((e, i) => {
                if (e.kind === "world") return (
                  <li key={e.id} className="world"><span className="tl-year">{e.year}</span><span className="tl-mark"><Icon name="globe" size={16} /></span>
                    <span className="row-text"><span className="row-title">{e.title}{e.endYear ? `, ${e.year}–${String(e.endYear).slice(2)}` : ""}</span>{!e.detail.includes(String(e.year)) && <span className="row-sub wrap">{e.detail}</span>}</span></li>
                );
                const { a, kind, title, what, place } = describe(e);
                return (
                  <li key={e.id} className={kind}><button type="button" onClick={() => open(a)}><span className={`tl-year ${list[i - 1]?.year === e.year ? "again" : ""}`}>{e.year}</span><span className="tl-mark"><Avatar person={a} size={36} /><i /></span>
                    <span className="row-text"><span className="row-title">{title}</span><span className="row-sub"><b>{what}</b>{place && ` · ${place}`}</span></span></button></li>
                );
              })}
            </ol>
          </section>
        ))}
      </div>
      <p className="section-foot center">Living relatives are left off the timeline to protect their privacy.</p>
      {options && createPortal(
        <Sheet title="Timeline Options" onClose={() => setOptions(false)}>
          <section className="section">
            <h3 className="section-title">Order</h3>
            <Segmented label="Order" value={newest ? "new" : "old"} options={[["old", "Oldest first"], ["new", "Newest first"]]} onChange={(v) => setNewest(v === "new")} />
          </section>
          <Group title="Show">
            {KINDS.map(([k, label]) => (
              <button key={k} type="button" role="switch" aria-checked={!hidden.has(k)} className={`row ${k}`} onClick={() => toggle(k)}>
                <i className="tl-dot" /><span className="row-text">{label}</span><span className="switch" />
              </button>
            ))}
          </Group>
        </Sheet>, document.body)}
    </Page>
  );
}
