"use client";

import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { PickerSheet } from "./Extras";
import { Avatar, Group, Icon, Page, PersonRow, useApp, useShare } from "./ui";
import { connect, connectToMe } from "@/lib/connection";
import { cap, curly, lifespan, plural, surnameOf } from "@/lib/format";
import { tapFeedback } from "@/lib/haptics";
import { FRASIER_ID, possessive, SAMMY_ID } from "@/lib/kinship";
import { shareUrl } from "@/lib/nav";
import type { Person } from "@/lib/types";

export function RelatedView({ aId, bId, onChange, onBack }: { aId: string | null; bId: string | null; onChange: (a: string | null, b: string | null) => void; onBack: () => void }) {
  const { data, people, me, open } = useApp();
  const share = useShare();
  const [picking, setPicking] = useState<"a" | "b" | null>(null);
  const a = people.get(aId ?? me?.id ?? SAMMY_ID)!;
  const b = bId ? people.get(bId) ?? null : null;
  const rel = b ? (a.id === me?.id ? connectToMe(data, me, b.id) : connect(data, a.id, b.id)) : null;
  const suggest = useMemo(() => [...new Set([me?.id, SAMMY_ID, FRASIER_ID, "I17", "I25", "I48", "I57", "I75"])].map((id) => (id ? people.get(id) : undefined)).filter((p): p is Person => Boolean(p)), [people, me]);
  const plain = rel ? rel.label.replace(/, through .*$/, "") : "";
  const label = plain.startsWith("related through") && rel?.brief && rel.brief.length <= 32 ? rel.brief : plain;

  const slot = (p: Person | null, which: "a" | "b") => (
    <button type="button" className="slot" onClick={() => setPicking(which)} aria-label={p ? `${p.displayName}, change` : "Choose a person"}>
      <span className="slot-face">
        {p ? <Avatar person={p} size={76} /> : <span className="slot-empty"><Icon name="plus" size={28} /></span>}
        {p && <i><Icon name="edit" size={12} /></i>}
      </span>
      <strong>{p ? (p.id === me?.id ? "You" : p.shortName) : "Choose"}</strong>
      <span>{p ? <>{surnameOf(p) || "\u00a0"}{lifespan(p) && <><br />{lifespan(p)}</>}</> : "someone"}</span>
    </button>
  );

  return (
    <Page title="How We’re Related" onBack={onBack} action={b ? <button type="button" className="icon-btn" aria-label="Share" onClick={() => share(shareUrl({ view: "related", a: a.id, b: b.id }), `${a.displayName} and ${b.displayName}`)}><Icon name="share" /></button> : <span />}>
      <div className="pair group">
        {slot(a, "a")}
        <button type="button" className="swap" aria-label="Swap people" disabled={!b} onClick={() => { if (b) { tapFeedback(); onChange(b.id, a.id); } }}><Icon name="swap" size={18} /></button>
        {slot(b, "b")}
      </div>
      {!rel ? (
        <Group title="Compare with">
          {suggest.filter((p) => p.id !== a.id).slice(0, 5).map((p) => <PersonRow key={p.id} person={p} onPick={() => onChange(a.id, p.id)} />)}
          <button type="button" className="row tint" onClick={() => setPicking("b")}><Icon name="search" size={18} />Find someone else</button>
        </Group>
      ) : (
        <div key={a.id + b!.id}>
          <div className="verdict">
            {rel.kind !== "self" && rel.kind !== "none" && <small>{b!.id === me?.id ? "You are" : `${b!.nameUnknown ? "This person" : b!.shortName} is`} {rel.kind === "distant" && (label.startsWith("related") || label === rel.brief) ? "" : label.includes(" of ") ? "the" : a.id === me?.id ? "your" : possessive(a.shortName)}</small>}
            <h2 className={label.length > 28 ? "long" : ""}>{rel.kind === "self" ? "Same person" : cap(label)}</h2>
            {((rel.kind !== "blood" && rel.kind !== "adoptive") || rel.label !== label) && <p>{rel.sentence}</p>}
          </div>
          {rel.kind !== "none" && rel.kind !== "self" && (
            <section className="section">
              <h3 className="section-title">{plural(rel.path.length - 1, "step")} apart</h3>
              <ol className="chain group">
                {rel.path.map((s, i) => {
                  const p = people.get(s.id)!;
                  const prev = i > 0 ? people.get(rel.path[i - 1].id)! : null;
                  const step = prev ? connect(data, prev.id, p.id).label.replace(/, through .*$/, "") : "";
                  return (
                    <li key={s.id + i}>
                      <button type="button" className="row person-row" onClick={() => open(p)}>
                        <Avatar person={p} />
                        <span className="row-text">
                          <span className="row-title">{curly(p.displayName)}</span>
                          <span className="row-sub">{prev ? [cap(step), lifespan(p)].filter(Boolean).join(" · ") : [p.id === me?.id ? "You" : "Starting point", lifespan(p)].filter(Boolean).join(" · ")}</span>
                        </span>
                        <Icon name="next" size={16} />
                      </button>
                    </li>
                  );
                })}
              </ol>
              <p className="section-foot">Read from top to bottom. Each step describes how that person relates to the one before.</p>
            </section>
          )}
        </div>
      )}
      {picking && createPortal(
        <PickerSheet title="Choose a Person" people={data.people} suggest={suggest} onClose={() => setPicking(null)}
          onPick={(p) => { if (picking === "a") onChange(p.id, bId); else onChange(a.id, p.id); setPicking(null); }} />,
        document.body)}
    </Page>
  );
}
