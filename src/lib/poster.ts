import { layoutEveryone } from "./everyone-layout";
import { visiblePeople } from "./layout";
import { layoutPedigree, NODE_H, NODE_W } from "./pedigree";
import type { FamilyData, Person } from "./types";

export type PosterSize = "letter" | "poster" | "roll";
export type PosterChart = "direct" | "ancestors" | "descendants" | "everyone";

type Line = { points: [number, number][]; color: string; width: number; dash?: number[] };
type Label = { text: string; x: number; y: number; size: number; bold?: boolean; color: string };
type Box = { x: number; y: number; w: number; h: number; fill: string; stroke: string; width: number; labels: Label[] };
export type Chart = { title: string; count: number; w: number; h: number; boxes: Box[]; lines: Line[]; labels: Label[]; notes: string[] };

const INK = "#2b2622";
const MUTED = "#6f665c";
const RULE = "#8a7f72";
const GOLD = "#a8742a";
const SIDES: Record<string, [string, string]> = {
  sammy: ["#fbf3ea", "#b07a48"],
  frasier: ["#edf6f3", "#3f8274"],
  both: ["#eef3fb", "#4f74b0"],
};
const ROW = 180;
const BOX_H = 104;

// Helvetica advance widths for ASCII 32-126, in thousandths of an em.
const WIDTHS = "278 278 355 556 556 889 667 191 333 333 389 584 278 333 278 278 556 556 556 556 556 556 556 556 556 556 278 278 584 584 584 556 1015 667 667 722 722 667 611 778 722 278 500 667 556 833 722 778 667 778 722 667 611 722 667 944 667 667 611 278 278 278 469 556 333 556 556 500 556 556 278 556 556 222 222 500 222 833 556 556 556 556 333 500 278 556 500 722 500 500 500 334 260 334 584".split(" ").map(Number);

function clean(text: string) {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .normalize("NFKD")
    .replace(/[^\x20-\x7e–]/g, "");
}

function measure(text: string, size: number, bold?: boolean) {
  let total = 0;
  for (const ch of text) total += ch === "–" ? 556 : WIDTHS[ch.charCodeAt(0) - 32] ?? 556;
  return (total / 1000) * size * (bold ? 1.08 : 1);
}

function wrap(text: string, size: number, max: number, bold?: boolean) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, size, bold) > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

function lifeYears(person: Person) {
  if (person.living) return "";
  if (!person.birthYear && !person.deathYear) return "";
  if (!person.birthYear) return `d. ${person.deathYear}`;
  if (!person.deathYear) return `b. ${person.birthYear}`;
  return `${person.birthYear}–${person.deathYear}`;
}

function place(person: Person) {
  if (person.living) return "";
  return clean((person.birth?.place ?? person.death?.place ?? "").split(",")[0]);
}

function chartPeople(data: FamilyData, chart: PosterChart, rootId: string) {
  const byId = new Map(data.people.filter((p) => !p.hideFromTree).map((p) => [p.id, p]));
  if (chart === "everyone") return new Set(byId.keys());
  if (chart === "direct") {
    const none = new Set<string>();
    return visiblePeople(data, { filter: "direct", openBranches: none, openFamilies: none }).visible;
  }
  const seen = new Set<string>();
  const queue = [rootId];
  while (queue.length) {
    const id = queue.shift()!;
    const person = byId.get(id);
    if (!person || seen.has(id)) continue;
    seen.add(id);
    const links = chart === "ancestors" ? person.parentLinks : person.childLinks;
    for (const link of links) if (link.type !== "step-parent") queue.push(link.id);
  }
  if (chart === "descendants") {
    for (const id of [...seen]) {
      for (const spouse of byId.get(id)!.spouseIds) if (byId.has(spouse)) seen.add(spouse);
    }
  }
  return seen;
}

function parsePath(d: string) {
  const tokens = d.trim().split(/[\s,]+/);
  const paths: [number, number][][] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < tokens.length; ) {
    const cmd = tokens[i++];
    if (cmd === "M") {
      x = Number(tokens[i++]);
      y = Number(tokens[i++]);
      paths.push([[x, y]]);
      continue;
    }
    if (cmd === "L") {
      x = Number(tokens[i++]);
      y = Number(tokens[i++]);
    } else if (cmd === "H") x = Number(tokens[i++]);
    else if (cmd === "V") y = Number(tokens[i++]);
    else break;
    paths[paths.length - 1]?.push([x, y]);
  }
  return paths;
}

export function buildChart(data: FamilyData, chart: PosterChart, rootId: string): Chart {
  const visible = chartPeople(data, chart, rootId);
  const people = data.people.filter((p) => visible.has(p.id));
  const root = data.people.find((p) => p.id === rootId);
  const gens = [...new Set(people.map((p) => p.generation))].sort((a, b) => b - a);
  const genY: Record<number, number> = {};
  gens.forEach((gen, i) => (genY[gen] = 70 + i * ROW));
  const layout = (chart === "everyone" ? layoutEveryone : layoutPedigree)(data.people, data.families, visible, genY);
  const xs = people.map((p) => layout.x.get(p.id) ?? 0);
  const shift = 70 - Math.min(...xs);
  const pos = new Map(people.map((p) => [p.id, { x: (layout.x.get(p.id) ?? 0) + shift, y: genY[p.generation] }]));

  const lines: Line[] = [];
  const labels: Label[] = [];
  const notes = new Set<string>();
  const families = new Map(data.families.map((f) => [f.id, f]));
  for (const link of layout.links) {
    if (link.kind === "marriage") {
      if (!link.key.endsWith("-marriage")) continue;
      const family = families.get(link.key.replace(/-marriage$/, ""));
      const [[x1, y], [x2]] = parsePath(link.d)[0];
      const a = x1 + shift - 4;
      const b = x2 + shift + 4;
      const dash = family?.divorced ? [6, 5] : undefined;
      if (dash) notes.add("divorced");
      lines.push({ points: [[a, y - 4], [b, y - 4]], color: INK, width: 1.8, dash });
      lines.push({ points: [[a, y + 4], [b, y + 4]], color: INK, width: 1.8, dash });
      continue;
    }
    const step = link.kind === "step";
    if (step) notes.add("step");
    else if (link.probable) notes.add("probable");
    for (const path of parsePath(link.d)) {
      const points = path.map(([x, y]): [number, number] => {
        // Stretch line ends to meet the slightly shorter printed boxes.
        let fixed = y;
        for (const gen of gens) {
          const row = genY[gen];
          if (Math.abs(y - (row + NODE_H / 2)) <= 6) fixed = row;
          if (Math.abs(y - (row - NODE_H / 2)) <= 6) fixed = row;
        }
        return [x + shift, fixed];
      });
      lines.push({
        points,
        color: step ? "#7a5430" : link.probable ? GOLD : RULE,
        width: 2,
        dash: step ? [2, 6] : link.probable ? [8, 6] : undefined,
      });
    }
    if (link.label && link.labelX != null && link.labelY != null) {
      labels.push({ text: link.label, x: link.labelX + shift, y: link.labelY, size: 12, color: "#7a5430" });
    }
  }

  const boxes = people.map((person): Box => {
    const { x, y } = pos.get(person.id)!;
    const [fill, stroke] = SIDES[person.side] ?? SIDES.both;
    const name = clean(person.displayName);
    let size = 16;
    let rows = wrap(name, size, NODE_W - 6, true);
    while ((rows.length > 3 || rows.some((r) => measure(r, size, true) > NODE_W - 4)) && size > 10) {
      size -= 1;
      rows = wrap(name, size, NODE_W - 6, true);
    }
    const extra = [lifeYears(person), place(person)].filter(Boolean);
    const lead = size * 1.18;
    const total = rows.length * lead + (extra.length ? 6 + extra.length * 15 : 0);
    let cursor = y - total / 2;
    const text: Label[] = rows.map((row) => {
      cursor += lead;
      return { text: row, x, y: cursor - lead * 0.22, size, bold: true, color: INK };
    });
    cursor += 6;
    for (const row of extra) {
      cursor += 15;
      const fit = Math.min(13, (13 * (NODE_W - 6)) / measure(row, 13));
      text.push({ text: row, x, y: cursor - 3, size: fit, color: MUTED });
    }
    const marked = (chart === "ancestors" || chart === "descendants") && person.id === rootId;
    return { x: x - NODE_W / 2 - 4, y: y - BOX_H / 2, w: NODE_W + 8, h: BOX_H, fill: marked ? "#fff4c9" : fill, stroke: marked ? INK : stroke, width: marked ? 4 : 2, labels: text };
  });

  const who = clean(root?.displayName ?? "");
  const title =
    chart === "ancestors" ? `Ancestors of ${who}`
    : chart === "descendants" ? `Descendants of ${who}`
    : chart === "everyone" ? "The Whole Family"
    : "Lampe & Lipton Family Tree";
  return {
    title,
    count: people.length,
    w: Math.max(...xs) + shift + 70,
    h: 140 + (gens.length - 1) * ROW,
    boxes,
    lines,
    labels,
    notes: [...notes],
  };
}

export function chartSvg(chart: Chart) {
  const esc = (s: string) => s.replace(/&/g, "&").replace(/</g, "<").replace(/>/g, ">");
  const text = (l: Label) =>
    `<text x="${l.x}" y="${l.y}" font-size="${l.size}" fill="${l.color}"${l.bold ? ' font-weight="700"' : ""}>${esc(l.text)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${chart.w} ${chart.h}" font-family="Helvetica, Arial, sans-serif" text-anchor="middle">${chart.lines
    .map((l) => `<polyline points="${l.points.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${l.color}" stroke-width="${l.width}"${l.dash ? ` stroke-dasharray="${l.dash.join(" ")}"` : ""}/>`)
    .join("")}${chart.labels.map(text).join("")}${chart.boxes
    .map((b) => `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="10" fill="${b.fill}" stroke="${b.stroke}" stroke-width="${b.width}"/>${b.labels.map(text).join("")}`)
    .join("")}</svg>`;
}

type Page = { w: number; h: number; scale: number; left: number; span: number; top: number; margin: number; head: number };

export function paginate(chart: Chart, size: PosterSize): Page[] {
  if (size === "roll") {
    const margin = 36;
    const head = 80;
    const scale = Math.min(0.6, (14000 - margin * 2) / chart.w);
    const w = Math.max(612, chart.w * scale + margin * 2);
    return [{ w, h: chart.h * scale + head + margin * 2 + 30, scale, left: 0, span: chart.w, top: margin + head, margin, head }];
  }
  const [w, h, margin, head] = size === "poster" ? [2592, 1728, 72, 170] : [792, 612, 28, 54];
  const availW = w - margin * 2;
  const availH = h - margin * 2 - head - 26;
  const fitH = Math.min(availH / chart.h, size === "poster" ? 1.6 : 0.75);
  const fit = Math.min(fitH, availW / chart.w);
  const floor = size === "poster" ? 0.3 : 0.36;
  const page = (scale: number, left: number, span: number): Page => ({
    w, h, scale, left, span, margin, head,
    top: margin + head + Math.max(0, (availH - chart.h * scale) / 2),
  });
  if (fit >= Math.min(floor, fitH)) return [page(fit, 0, chart.w)];

  const scale = Math.min(fitH, size === "poster" ? 0.45 : 0.42);
  const max = availW / scale;
  const count = Math.ceil(chart.w / (max - 80));
  const cuts = (x: number) => chart.boxes.filter((b) => x > b.x - 2 && x < b.x + b.w + 2).length;
  const pages: Page[] = [];
  let left = 0;
  while (left < chart.w - 1) {
    let right = chart.w;
    if (chart.w - left > max) {
      const target = Math.min(left + max, left + chart.w / count + 60);
      right = target;
      let best = Infinity;
      for (let x = target; x > target - 200; x -= 4) {
        const n = cuts(x);
        if (n < best) {
          best = n;
          right = x;
        }
        if (!n) break;
      }
    }
    pages.push(page(scale, left, right - left));
    left = right;
  }
  return pages;
}

const n = (v: number) => String(Math.round(v * 100) / 100);
const rgb = (hex: string) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");
const str = (s: string) => `(${clean(s).replace(/[\\()]/g, "\\$&").replace(/–/g, "\\226")})`;

function textOp(text: string, x: number, y: number, size: number, color: string, bold = false, align: "c" | "l" | "r" = "c", flip = false) {
  const width = measure(text, size, bold);
  const start = align === "c" ? x - width / 2 : align === "r" ? x - width : x;
  return `${rgb(color)} rg BT /${bold ? "F2" : "F1"} ${n(size)} Tf 1 0 0 ${flip ? -1 : 1} ${n(start)} ${n(y)} Tm ${str(text)} Tj ET`;
}

function roundRect(x: number, y: number, w: number, h: number, r: number) {
  const k = r * 0.45;
  const [x2, y2] = [x + w, y + h];
  return [
    `${n(x + r)} ${n(y)} m`, `${n(x2 - r)} ${n(y)} l`, `${n(x2 - k)} ${n(y)} ${n(x2)} ${n(y + k)} ${n(x2)} ${n(y + r)} c`,
    `${n(x2)} ${n(y2 - r)} l`, `${n(x2)} ${n(y2 - k)} ${n(x2 - k)} ${n(y2)} ${n(x2 - r)} ${n(y2)} c`,
    `${n(x + r)} ${n(y2)} l`, `${n(x + k)} ${n(y2)} ${n(x)} ${n(y2 - k)} ${n(x)} ${n(y2 - r)} c`,
    `${n(x)} ${n(y + r)} l`, `${n(x)} ${n(y + k)} ${n(x + k)} ${n(y)} ${n(x + r)} ${n(y)} c h`,
  ].join(" ");
}

function pageStream(chart: Chart, page: Page, index: number, total: number, updated: string) {
  const { w, h, scale, margin, head, left, span } = page;
  const ops: string[] = [];
  const titleSize = Math.min(head * 0.4, ((head * 0.4) * (w - margin * 2)) / measure(chart.title, head * 0.4, true));
  ops.push(textOp(chart.title, w / 2, h - margin - titleSize, titleSize, INK, true));
  const sub = `${chart.count} ${chart.count === 1 ? "person" : "people"}  |  Updated ${updated}${total > 1 ? `  |  Page ${index + 1} of ${total}` : ""}`;
  const small = head * 0.17;
  ops.push(textOp(sub, w / 2, h - margin - titleSize - small * 1.8, small, MUTED));

  const drawW = span * scale;
  const ox = (w - drawW) / 2;
  const oy = h - page.top;
  ops.push("q", `${n(ox)} ${n(oy - chart.h * scale)} ${n(drawW)} ${n(chart.h * scale)} re W n`);
  ops.push(`${n(scale)} 0 0 ${n(-scale)} ${n(ox - left * scale)} ${n(oy)} cm 1 J 1 j`);
  const inView = (a: number, b: number) => b >= left && a <= left + span;
  for (const line of chart.lines) {
    const xs = line.points.map((p) => p[0]);
    if (!inView(Math.min(...xs), Math.max(...xs))) continue;
    ops.push(`${rgb(line.color)} RG ${line.width} w [${(line.dash ?? []).join(" ")}] 0 d ${line.points.map(([x, y], i) => `${n(x)} ${n(y)} ${i ? "l" : "m"}`).join(" ")} S`);
  }
  ops.push("[] 0 d");
  for (const l of chart.labels) if (inView(l.x, l.x)) ops.push(textOp(l.text, l.x, l.y, l.size, l.color, false, "c", true));
  for (const b of chart.boxes) {
    if (!inView(b.x, b.x + b.w)) continue;
    ops.push(`${rgb(b.fill)} rg ${rgb(b.stroke)} RG ${b.width} w ${roundRect(b.x, b.y, b.w, b.h, 10)} B`);
    for (const l of b.labels) ops.push(textOp(l.text, l.x, l.y, l.size, l.color, l.bold, "c", true));
  }
  ops.push("Q");

  const legend = ["Double line: married"];
  if (chart.notes.includes("divorced")) legend.push("Dashed double line: divorced");
  if (chart.notes.includes("probable")) legend.push("Gold dashes: probable");
  if (chart.notes.includes("step")) legend.push("Dotted: step");
  const foot = Math.min(small, 9 * (head / 54));
  ops.push(textOp(legend.join("  |  "), margin, margin, foot, MUTED, false, "l"));
  if (total > 1) {
    const join = [index > 0 ? `< Joins page ${index}` : "", index < total - 1 ? `Joins page ${index + 2} >` : ""].filter(Boolean).join("    ");
    ops.push(textOp(join, w - margin, margin, foot, MUTED, false, "r"));
  }
  return ops.join("\n");
}

export function buildPosterPdf(chart: Chart, size: PosterSize, updated: string) {
  const pages = paginate(chart, size);
  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "", font("Helvetica"), font("Helvetica-Bold")];
  const kids: string[] = [];
  pages.forEach((page, i) => {
    const stream = pageStream(chart, page, i, pages.length, updated);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(page.w)} ${n(page.h)}] /Contents ${objects.length} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`);
    kids.push(`${objects.length} 0 R`);
  });
  objects[1] = `<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${kids.length} >>`;
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  const slug = chart.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return { bytes: new TextEncoder().encode(pdf), filename: `${slug}-${size}.pdf` };
}

export function canSharePoster() {
  return window.matchMedia("(pointer: coarse)").matches && Boolean(navigator.canShare?.({ files: [new File([""], "tree.pdf", { type: "application/pdf" })] }));
}

export async function sharePoster(chart: Chart, size: PosterSize, updated: string) {
  const { bytes, filename } = buildPosterPdf(chart, size, updated);
  try {
    await navigator.share({ files: [new File([bytes as BlobPart], filename, { type: "application/pdf" })], title: chart.title });
  } catch (e) {
    if ((e as Error).name !== "AbortError") downloadPoster(chart, size, updated);
  }
}

export function openPoster(chart: Chart, size: PosterSize, updated: string) {
  const { bytes } = buildPosterPdf(chart, size, updated);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  window.open(url, "_blank", "noopener");
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function downloadPoster(chart: Chart, size: PosterSize, updated: string) {
  const { bytes, filename } = buildPosterPdf(chart, size, updated);
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
