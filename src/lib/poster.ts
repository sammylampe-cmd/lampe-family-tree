import type { FamilyData, Person } from "./types";

export type PosterSize = "letter" | "poster";
export type PosterChart = "direct" | "descendants";

const SIZES: Record<PosterSize, { width: number; height: number; label: string }> = {
  letter: { width: 612, height: 792, label: "letter" },
  poster: { width: 24 * 72, height: 36 * 72, label: "24x36" },
};

function lifeYears(person: Person) {
  if (person.living) return "";
  if (!person.birthYear && !person.deathYear) return "";
  return `${person.birthYear ?? ""}-${person.deathYear ?? ""}`;
}

function pdfEscape(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[^\x20-\x7E]/g, "")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

export function posterPeople(data: FamilyData, chart: PosterChart) {
  const people = data.people.filter((person) => !person.hideFromTree);
  if (chart === "direct") return people.filter((person) => person.directLine);
  return people;
}

function pageStream(
  title: string,
  people: Person[],
  page: { width: number; height: number },
  size: PosterSize,
) {
  const margin = size === "poster" ? 42 : 28;
  const font = size === "poster" ? 8 : 8;
  const cols = size === "poster" ? 6 : 3;
  const rowH = size === "poster" ? 28 : 32;
  const commands = [
    "BT",
    `/F1 ${size === "poster" ? 22 : 16} Tf`,
    `1 0 0 1 ${margin} ${page.height - margin} Tm`,
    `(${pdfEscape(title)}) Tj`,
    "ET",
  ];
  let row = 0;
  let col = 0;
  let lastGeneration: number | null = null;
  people.forEach((person) => {
    if (person.generation !== lastGeneration) {
      if (col !== 0) {
        row += 1;
        col = 0;
      }
      const y = page.height - margin - 28 - row * rowH;
      commands.push("BT", `/F1 ${font} Tf`, `1 0 0 1 ${margin} ${y} Tm`, `(${pdfEscape(`Generation ${person.generation}`)}) Tj`, "ET");
      lastGeneration = person.generation;
      row += 1;
    }
    const x = margin + col * ((page.width - margin * 2) / cols);
    const y = page.height - margin - 28 - row * rowH;
    const years = lifeYears(person);
    commands.push("BT", `/F1 ${font} Tf`, `1 0 0 1 ${x} ${y} Tm`, `(${pdfEscape(person.displayName)}) Tj`);
    if (years) commands.push("0 -10 Td", `(${pdfEscape(years)}) Tj`);
    commands.push("ET");
    col += 1;
    if (col >= cols) {
      col = 0;
      row += 1;
    }
  });
  return commands.join("\n");
}

export function buildPosterPdf(data: FamilyData, chart: PosterChart, size: PosterSize) {
  const page = SIZES[size];
  const people = posterPeople(data, chart).sort(
    (a, b) => b.generation - a.generation || a.displayName.localeCompare(b.displayName),
  );
  const margin = size === "poster" ? 42 : 28;
  const cols = size === "poster" ? 6 : 3;
  const rowH = size === "poster" ? 28 : 32;
  const rows = Math.max(1, Math.floor((page.height - margin * 2 - 28) / rowH));
  const perPage = Math.max(8, cols * rows - 16);
  const pages: string[] = [];
  for (let start = 0; start < Math.max(people.length, 1); start += perPage) {
    const slice = people.slice(start, start + perPage);
    const title = `${chart === "direct" ? "Direct line" : "Full descendants"} · ${start + 1}-${start + slice.length}`;
    pages.push(pageStream(title, slice, page, size));
  }

  const objects: string[] = [];
  const pageIds: number[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push(""); // pages filled later
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  const fontId = 3;
  pages.forEach((stream) => {
    const contentId = objects.length + 1;
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    const pageId = objects.length + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Contents ${contentId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`,
    );
    pageIds.push(pageId);
  });
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return { bytes: new TextEncoder().encode(pdf), filename: `family-tree-${chart}-${page.label}.pdf` };
}

export function downloadPoster(data: FamilyData, chart: PosterChart, size: PosterSize) {
  const poster = buildPosterPdf(data, chart, size);
  const blob = new Blob([poster.bytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = poster.filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
