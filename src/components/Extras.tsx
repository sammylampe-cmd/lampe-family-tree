"use client";

import { useMemo, useState } from "react";
import { Avatar, Empty, Group, Icon, PersonRow, Row, SearchField, Segmented, Sheet, copyText, useApp, useShare } from "./ui";
import { findPeople, lineage, plural } from "@/lib/format";
import { tapFeedback } from "@/lib/haptics";
import { casualName } from "@/lib/kinship";
import { setMe } from "@/lib/me";
import { shareUrl } from "@/lib/nav";
import type { Person } from "@/lib/types";

// Set an address here to send corrections straight to that inbox. It will be visible on the public site.
const FIX_EMAIL = "";

export type Theme = "auto" | "light" | "dark";

export function MenuSheet({ theme, onTheme, onClose }: { theme: Theme; onTheme: (t: Theme) => void; onClose: () => void }) {
  const { data, people, me, pickMe, focus, open, related, print, fix } = useApp();
  const share = useShare();
  const line = useMemo(() => (me ? lineage(people, me.id) : null), [people, me]);
  const summary = line ? [line.up.size && plural(line.up.size, "ancestor"), line.down.size && plural(line.down.size, "descendant")].filter(Boolean).join(" · ") : "";
  return (
    <Sheet title="Menu" onClose={onClose}>
      <Group>
        <button type="button" className="row me-card" onClick={() => (me ? open(me) : pickMe())}>
          {me ? <Avatar person={me} size={56} /> : <span className="menu-anon big"><Icon name="person" size={28} /></span>}
          <span className="row-text"><strong className="row-title">{me ? casualName(me) : "Who are you?"}</strong><span className="row-sub wrap">{me ? summary || "Viewing the tree as you" : "See how everyone is related to you"}</span></span>
          <Icon name="next" size={16} />
        </button>
        {me && <Row icon="people" title="Go to my family" onClick={() => focus(me)} />}
        {me && <Row icon="swap" tint="#34a853" title="Switch person" onClick={pickMe} />}
      </Group>
      <Group>
        <Row icon="link" tint="#5856d6" title="How are we related?" onClick={() => related()} />
        <Row icon="print" tint="#8e8e93" title="Print a family tree" sub="PDF for home or a print shop" onClick={() => print()} />
        <Row icon="edit" tint="#f08c00" title="Suggest a fix" onClick={() => fix()} />
        <Row icon="share" tint="#0a84ff" title="Share the family tree" onClick={() => share(shareUrl({}), "Lampe & Lipton Family Tree")} />
      </Group>
      <section className="section">
        <h3 className="section-title">Appearance</h3>
        <Segmented label="Appearance" value={theme} onChange={onTheme} options={[["auto", "Automatic"], ["light", "Light"], ["dark", "Dark"]]} />
      </section>
      <Group title="Reading the tree" foot={`${data.people.length} people across ${data.meta.generations} generations. Updated ${data.meta.updated}. Birth dates and places of living relatives are kept private.`}>
        <div className="legend pad">
          <span><i className="swatch sammy" />Sammy’s side</span>
          <span><i className="swatch frasier" />Frasier’s side</span>
          {[["descent", "Parent and child"], ["couple", "Married"], ["divorced", "Divorced"], ["probable", "Probable"], ["step", "Step-relative"]].map(([k, t]) => <span key={k}><i className={`key ${k}`} />{t}</span>)}
          <span><i className="key-more">+2</i>Tap for more</span>
        </div>
      </Group>
    </Sheet>
  );
}

export function PickerSheet({ title, lede, people, suggest, onPick, onClose, top }: { title: string; lede?: string; people: Person[]; suggest: Person[]; onPick: (p: Person) => void; onClose: () => void; top?: React.ReactNode }) {
  const [q, setQ] = useState("");
  const list = q.trim() ? findPeople(people, q) : suggest;
  return (
    <Sheet title={title} onClose={onClose} full>
      {lede && !q && <p className="lede">{lede}</p>}
      <div className="sheet-sticky"><SearchField value={q} onChange={setQ} placeholder="Search by name" autoFocus onEnter={() => { if (q.trim() && list.length === 1) onPick(list[0]); }} /></div>
      {!q && top}
      {list.length ? (
        <Group title={q.trim() ? plural(list.length, "match", "matches") : "Suggestions"} foot={list.length > 40 ? "Keep typing to narrow the list." : undefined}>
          {list.slice(0, 40).map((p) => <PersonRow key={p.id} person={p} onPick={onPick} trail={<span />} />)}
        </Group>
      ) : <Empty icon="search" title="No matches" text="Try just a first name or a maiden name." />}
    </Sheet>
  );
}

export function MeSheet({ onClose, onPicked }: { onClose: () => void; onPicked: (p: Person) => void }) {
  const { data, me, toast } = useApp();
  const living = useMemo(() => data.people.filter((p) => p.living && !p.nameUnknown && !p.hideFromTree), [data]);
  const near = me ? [...me.spouseIds, ...me.parentIds, ...me.siblingIds, ...me.childIds] : [];
  const suggest = me
    ? near.map((id) => living.find((p) => p.id === id)).filter((p): p is Person => Boolean(p))
    : living.filter((p) => p.generation <= 4 && p.generation > 1 && (p.directLine || ["I4", "I5", "I15", "I12"].includes(p.id))).slice(0, 10);
  return (
    <PickerSheet title={me ? "Switch Person" : "Who Are You?"} lede={me ? undefined : "Find your name and the tree will show how everyone is related to you. Your choice stays on this device."} people={living} suggest={suggest}
      onPick={(p) => { setMe(p.id); onPicked(p); }} onClose={onClose}
      top={me && <Group><button type="button" className="row danger" onClick={() => { setMe(null); toast("View reset"); onClose(); }}>Stop viewing as {me.shortName}</button></Group>} />
  );
}

const TOPICS: [string, string][] = [
  ["Correction", "What’s wrong, and what should it say?"],
  ["Add details", "Add a date, place, or anything else you know."],
  ["Missing person", "Who is missing, and how are they related?"],
  ["Story", "Share a story or memory worth keeping."],
  ["Photo", "Who’s in the photo, and when was it taken? You can attach it to your message."],
];
// Unsent text survives closing the sheet by accident.
const drafts = new Map<string, { topic: string; details: string; source: string }>();

export function FixSheet({ person: initial, onClose }: { person: Person | null; onClose: () => void }) {
  const { data, me, toast } = useApp();
  const key = initial?.id ?? "";
  const draft = drafts.get(key);
  const [person, setPerson] = useState(initial);
  const [picking, setPicking] = useState(false);
  const [topic, setTopic] = useState(draft?.topic ?? TOPICS[initial ? 0 : 2][0]);
  const [details, setDetails] = useState(draft?.details ?? "");
  const [source, setSource] = useState(draft?.source ?? "");
  const [from, setFrom] = useState(me ? casualName(me) : "");
  const [manual, setManual] = useState(false);
  const [done, setDone] = useState<"" | "sent" | "copied">("");
  const subject = `Family tree: ${topic.toLowerCase()}${person ? ` for ${person.displayName}` : ""}`;
  const message = [subject, person ? `Profile: ${person.displayName} (${person.id})\n${shareUrl({ person: person.id })}` : "", details.trim(), source.trim() && `Source: ${source.trim()}`, from.trim() && `From: ${from.trim()}`].filter(Boolean).join("\n\n");
  const ready = details.trim().length > 2;
  const canShare = typeof navigator.share === "function";
  const keep = (patch: Partial<{ topic: string; details: string; source: string }>) => drafts.set(key, { topic, details, source, ...patch });
  const finish = (how: "sent" | "copied") => { drafts.delete(key); setDone(how); };
  const mail = () => { window.location.href = `mailto:${FIX_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`; };
  const copy = async () => { if (await copyText(message)) finish("copied"); else { setManual(true); toast("Select the text below to copy it"); } };
  async function send() {
    tapFeedback();
    if (FIX_EMAIL) return mail();
    if (!canShare) return copy();
    try {
      await navigator.share({ title: subject, text: message });
      finish("sent");
    } catch (e) {
      if ((e as Error).name !== "AbortError") await copy();
    }
  }

  return (
    <>
      <Sheet title="Suggest a Fix" onClose={onClose} full={!done} footer={!done && (
        <>
          <button type="button" className="btn block" disabled={!ready} onClick={send}><Icon name={FIX_EMAIL || canShare ? "send" : "copy"} size={19} />{FIX_EMAIL ? "Send by Email" : canShare ? "Send to Sammy" : "Copy Message"}</button>
          {(FIX_EMAIL || canShare) ? <button type="button" className="link" disabled={!ready} onClick={copy}>Copy message instead</button>
            : <button type="button" className="link" disabled={!ready} onClick={mail}>Open in email instead</button>}
        </>
      )}>
        {done ? (
        <div className="done">
          <span className="done-mark"><Icon name="check" size={34} /></span>
          <h3>{done === "sent" ? "Thank you" : "Message copied"}</h3>
          <p>{done === "sent" ? "Sammy reviews every suggestion before the tree changes." : "Paste it into a text or email to Sammy. Every suggestion is reviewed before the tree changes."}</p>
          <button type="button" className="btn block" onClick={onClose}>Done</button>
          {done === "copied" && <button type="button" className="btn tinted block" onClick={mail}>Open in Email Instead</button>}
        </div>
        ) : (
        <form className="form" onSubmit={(e) => { e.preventDefault(); if (ready) void send(); }}>
          <Group title="About">
            {person ? <PersonRow person={person} sub={topic === "Missing person" ? "Related to this person" : undefined} onPick={() => setPicking(true)} trail={<span className="tint change">Change</span>} />
              : <Row icon="people" tint="#8e8e93" title="The whole tree" sub="Tap to choose a person" onClick={() => setPicking(true)} />}
          </Group>
          <section className="section">
            <h3 className="section-title">What kind of change?</h3>
            <div className="chips wrap" role="group" aria-label="Type of suggestion">
              {TOPICS.map(([t]) => <button key={t} type="button" className="chip" aria-pressed={t === topic} onClick={() => { tapFeedback(); setTopic(t); keep({ topic: t }); }}>{t}</button>)}
            </div>
          </section>
          <Group title="Details">
            <textarea className="field" rows={4} maxLength={1500} required aria-label="Details" value={details} onChange={(e) => { setDetails(e.target.value); keep({ details: e.target.value }); }} placeholder={TOPICS.find(([t]) => t === topic)?.[1]} />
          </Group>
          <Group foot={FIX_EMAIL ? "This opens your email app. Sammy reviews every change." : canShare ? "Choose Sammy in your messages or email. Every change is reviewed before it appears." : "Copy this into a text or email to Sammy. Every change is reviewed before it appears."}>
            <label className="field-row"><span>Source</span><input maxLength={200} value={source} onChange={(e) => { setSource(e.target.value); keep({ source: e.target.value }); }} placeholder="How you know (optional)" /></label>
            <label className="field-row"><span>From</span><input maxLength={80} value={from} onChange={(e) => setFrom(e.target.value)} placeholder="Your name" autoComplete="name" /></label>
          </Group>
          {manual && <textarea className="field group" rows={6} readOnly value={message} aria-label="Message to copy" onFocus={(e) => e.currentTarget.select()} />}
        </form>
        )}
      </Sheet>
      {picking && <PickerSheet title="Choose a Person" people={data.people} suggest={data.people.filter((p) => (me ? [me.id, ...me.parentIds, ...me.spouseIds, ...me.childIds].includes(p.id) : p.directLine)).slice(0, 8)}
        onClose={() => setPicking(false)} onPick={(p) => { setPerson(p); setPicking(false); }} />}
    </>
  );
}
