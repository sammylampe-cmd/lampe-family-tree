"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { PickerSheet } from "./Extras";
import { Empty, Group, Icon, PersonRow, Segmented, Sheet, useApp } from "./ui";
import { tapFeedback } from "@/lib/haptics";
import { SAMMY_ID } from "@/lib/kinship";
import { buildChart, canSharePoster, chartSvg, downloadPoster, openPoster, sharePoster, paginate, type PosterChart, type PosterSize } from "@/lib/poster";

const CHARTS: [PosterChart, string, string, string][] = [
  ["ancestors", "Ancestors", "up", "Parents, grandparents, and further back"],
  ["descendants", "Descendants", "down", "Children, grandchildren, and their spouses"],
  ["direct", "Direct line", "tree", "The main Lampe and Lipton lines"],
  ["everyone", "Everyone", "people", "Every relative in the tree"],
];
const SIZES: [PosterSize, string][] = [["letter", "Home printer"], ["poster", "24 × 36 in"], ["roll", "One sheet"]];

export function PosterSheet({ startId, onClose }: { startId: string | null; onClose: () => void }) {
  const { data, people, me, toast } = useApp();
  const start = startId ? people.get(startId) : me;
  const [kind, setKind] = useState<PosterChart>(start ? (start.parentIds.length && !(start.generation >= 4 && start.childIds.length) ? "ancestors" : "descendants") : "direct");
  const [size, setSize] = useState<PosterSize>("letter");
  const [rootId, setRootId] = useState(start?.id ?? SAMMY_ID);
  const [whole, setWhole] = useState(false);
  const [picking, setPicking] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const list = useMemo(() => data.people.filter((p) => !p.hideFromTree && !p.nameUnknown), [data]);
  const rooted = kind === "ancestors" || kind === "descendants";
  const chart = useMemo(() => buildChart(data, kind, rooted ? rootId : SAMMY_ID), [data, kind, rooted, rootId]);
  const svg = useMemo(() => chartSvg(chart), [chart]);
  const pages = paginate(chart, size);
  const inch = (pt: number) => Math.round(pt / 72);
  const root = people.get(rootId)!;
  const ok = chart.count >= 2;
  const sharable = canSharePoster();
  // Wide charts open large enough to read, centered on the person they start from.
  const width = chart.w * Math.max(0.55, Math.min(0.7, 260 / chart.h));
  const wide = width > Math.min(window.innerWidth, 580) * 1.1;

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || whole) return;
    const mark = chart.boxes.find((b) => b.width === 4);
    const k = width / chart.w, view = el.clientWidth / k;
    // Keep the starting person in frame while showing as many relatives as possible.
    const band = chart.boxes.filter((b) => (kind === "descendants" ? b.y < 500 : b.y > chart.h - 560));
    const home = mark ? mark.x + mark.w / 2 : chart.w / 2;
    let x = home, most = -1;
    for (let c = home - view * 0.35; c <= home + view * 0.35; c += 20) {
      const n = band.filter((b) => b.x > c - view / 2 && b.x + b.w < c + view / 2).length - Math.abs(c - home) / view;
      if (n > most) { most = n; x = c; }
    }
    el.scrollLeft = x * k - el.clientWidth / 2;
    el.scrollTop = kind === "descendants" ? 0 : el.scrollHeight;
  }, [chart, whole, kind, width]);

  const save = () => { tapFeedback(); downloadPoster(chart, size, data.meta.updated); toast("PDF downloaded"); };

  return (
    <>
      <Sheet title="Print a Tree" onClose={onClose} full footer={ok && (
        sharable ? <>
          <button className="btn block" type="button" onClick={() => sharePoster(chart, size, data.meta.updated)}><Icon name="share" size={19} />Print or Share PDF</button>
          <button className="link" type="button" onClick={save}>Download instead</button>
        </> : <>
          <button className="btn block" type="button" onClick={save}><Icon name="download" size={19} />Download PDF</button>
          {window.matchMedia("(pointer: fine)").matches && <button className="link" type="button" onClick={() => openPoster(chart, size, data.meta.updated)}>Open to print</button>}
        </>
      )}>
        <div className="charts" role="radiogroup" aria-label="Chart">
          {CHARTS.map(([id, label, icon]) => (
            <button key={id} type="button" role="radio" aria-checked={id === kind} onClick={() => { tapFeedback(); setKind(id); setWhole(false); }}><Icon name={icon} size={20} />{label}</button>
          ))}
        </div>
        <p className="section-foot center">{CHARTS.find(([id]) => id === kind)![3]}</p>
        {rooted && <Group title={kind === "ancestors" ? "Ancestors of" : "Descendants of"}><PersonRow person={root} sub={root.id === me?.id ? "You" : undefined} onPick={() => setPicking(true)} trail={<span className="tint change">Change</span>} /></Group>}
        {!ok ? <Empty icon="tree" title={`No ${kind} recorded`} text="Choose someone else to build this chart."><button type="button" className="btn tinted small" onClick={() => setPicking(true)}>Choose someone</button></Empty> : (
          <>
            <section className="section">
              <div className="section-head">
                <h3 className="section-title">Preview · {chart.count} people</h3>
                {wide && <button type="button" className="link" onClick={() => setWhole(!whole)}>{whole ? "Zoom in" : "See all"}</button>}
              </div>
              <div ref={box} className={`preview no-drag ${whole || !wide ? "whole" : ""}`}>
                <div style={{ width: whole || !wide ? "100%" : width }} role="img" aria-label={`Preview of ${chart.title}`} dangerouslySetInnerHTML={{ __html: svg }} />
              </div>
            </section>
            <section className="section">
              <h3 className="section-title">Paper</h3>
              <Segmented label="Paper size" value={size} options={SIZES} onChange={setSize} />
              <p className="section-foot">{size === "roll" ? `A single ${inch(pages[0].w)} × ${inch(pages[0].h)} inch page, best for a print shop or for viewing on screen.` : pages.length > 1 ? `${pages.length} landscape pages that join side by side.` : `Fits on one landscape ${size === "letter" ? "letter-size " : ""}page.`} Living relatives appear by name only.</p>
              {size === "letter" && pages.length > 6 && <button type="button" className="link hint-link" onClick={() => setSize("poster")}>Use poster paper instead</button>}
            </section>
          </>
        )}
      </Sheet>
      {picking && <PickerSheet title="Choose a Person" people={list} onClose={() => setPicking(false)} onPick={(p) => { setRootId(p.id); setPicking(false); }}
        suggest={list.filter((p) => p.directLine && (kind === "descendants" ? p.generation >= 5 : p.generation <= 3)).slice(0, 10)} />}
    </>
  );
}
