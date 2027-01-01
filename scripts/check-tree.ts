import { loadFamily } from "../src/lib/family-data";
import { layoutFocus, layoutTree, sidePeople } from "../src/lib/layout";

const data = loadFamily();
const people = data.people;
const expected = people.length;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function assertFullTree(label: string, showEveryone: boolean, filter: "all" | "direct") {
  const layout = layoutTree(data, {
    filter,
    openBranches: new Set(),
    openFamilies: new Set(),
    showEveryone,
  });
  const placed = new Set(layout.nodes.map((node) => node.id));
  const missing = people.filter((person) => !placed.has(person.id));
  if (layout.nodes.length !== expected || placed.size !== expected || missing.length) {
    fail(
      `${label}: rendered ${layout.nodes.length} nodes for ${expected} people` +
        (missing.length ? `; missing ${missing.map((person) => `${person.id} ${person.displayName}`).join(", ")}` : ""),
    );
  }
  if (layout.visibleIds.size !== expected) {
    fail(`${label}: visible set has ${layout.visibleIds.size} people, expected ${expected}`);
  }
  return layout;
}

const everyone = assertFullTree("Expand all", true, "direct");
assertFullTree("Everyone", true, "all");

const pamelaBranch = ["I297", "I30", "I403", "I402", "I370", "I371", "I298", "I60", "I78", "I415"];
for (const id of pamelaBranch) {
  if (!everyone.visibleIds.has(id)) fail(`Expand all is missing ${id}`);
}

const opened = layoutTree(data, {
  filter: "all",
  openBranches: new Set(["Laviage / Nathan"]),
  openFamilies: new Set(),
});
for (const id of ["I297", "I30", "I403", "I402", "I370", "I371", "I298"]) {
  if (!opened.visibleIds.has(id)) fail(`Opening Laviage / Nathan still hides ${id}`);
}

const walk = [
  ["I297", "I30"],
  ["I30", "I60"],
  ["I60", "I78"],
  ["I78", "I58"],
  ["I58", "I27"],
  ["I27", "I14"],
] as const;
for (const [focusId, relativeId] of walk) {
  const layout = layoutFocus(data, focusId, true);
  if (!layout.visibleIds.has(focusId) || !layout.visibleIds.has(relativeId)) {
    fail(`Focus on ${focusId} does not show ${relativeId}`);
  }
}

const nini = layoutFocus(data, "I27", true);
if (!nini.visibleIds.has("I14") || !nini.visibleIds.has("I6")) {
  fail("Focus on Harriet does not reach Lisa and Frasier");
}

const sammySide = sidePeople(data, "sammy");
const frasierSide = sidePeople(data, "frasier");
const sammyLayout = layoutTree(data, {
  filter: "sammy",
  openBranches: new Set(),
  openFamilies: new Set(),
  showEveryone: true,
  side: "sammy",
});
const frasierLayout = layoutTree(data, {
  filter: "frasier",
  openBranches: new Set(),
  openFamilies: new Set(),
  showEveryone: true,
  side: "frasier",
});
if (sammyLayout.nodes.length !== sammySide.size) fail(`Sammy's side rendered ${sammyLayout.nodes.length}, expected ${sammySide.size}`);
if (frasierLayout.nodes.length !== frasierSide.size) {
  fail(`Frasier's side rendered ${frasierLayout.nodes.length}, expected ${frasierSide.size}`);
}

const sammyCollapsed = layoutTree(data, {
  filter: "sammy",
  openBranches: new Set(),
  openFamilies: new Set(),
  side: "sammy",
});
const frasierCollapsed = layoutTree(data, {
  filter: "frasier",
  openBranches: new Set(),
  openFamilies: new Set(),
  side: "frasier",
});
if (sammyCollapsed.nodes.length >= sammySide.size) fail("Sammy's side collapsed view is not smaller than the expanded side");
if (frasierCollapsed.nodes.length >= frasierSide.size) fail("Frasier's side collapsed view is not smaller than the expanded side");
if (!sammyCollapsed.clusters.length) fail("Sammy's side collapsed view has no branch chips");
if (!frasierCollapsed.clusters.length) fail("Frasier's side collapsed view has no branch chips");
for (const id of ["I3", "I6", "I1", "I2", "I7"]) {
  if (!sammyCollapsed.visibleIds.has(id)) fail(`Sammy's side collapsed view is missing ${id}`);
}
for (const id of ["I3", "I6", "I1", "I2", "I84"]) {
  if (!frasierCollapsed.visibleIds.has(id)) fail(`Frasier's side collapsed view is missing ${id}`);
}
if (sammyCollapsed.visibleIds.has("I297") || frasierCollapsed.visibleIds.has("I297")) {
  fail("Collapsed side views should start without Pamela");
}
if (sammyCollapsed.visibleIds.has("I85") || frasierCollapsed.visibleIds.has("I85")) {
  fail("Collapsed side views should start without Forrest");
}
if (frasierCollapsed.visibleIds.has("I13")) fail("Frasier's side collapsed view should hide Bennett");
if (!frasierLayout.visibleIds.has("I13")) fail("Frasier's side expanded view is missing Bennett");
const frasierBranch = frasierCollapsed.clusters.find((cluster) => cluster.id === "Laviage / Nathan");
if (!frasierBranch) fail("Frasier's side collapsed view is missing the Laviage / Nathan branch");
const frasierOpened = layoutTree(data, {
  filter: "frasier",
  openBranches: new Set(["Laviage / Nathan"]),
  openFamilies: new Set(),
  side: "frasier",
});
if (!frasierOpened.visibleIds.has("I297")) fail("Opening Laviage / Nathan on Frasier's side did not reveal Pamela");
if (frasierOpened.visibleIds.has("I7")) fail("Opening a Frasier-side branch crossed into Sammy's ancestry");

for (const id of ["I3", "I6", "I1", "I2", "I7", "I10"]) {
  if (!sammySide.has(id)) fail(`Sammy's side is missing ${id}`);
}
for (const id of ["I297", "I85", "I15", "I137", "I139", "I140", "I141", "I16", "I138", "I142", "I143"]) {
  if (sammySide.has(id)) fail(`Sammy's side should not include ${id}`);
  if (!frasierSide.has(id)) fail(`Frasier's side is missing ${id}`);
}
for (const id of ["I3", "I6", "I1", "I2"]) {
  if (!frasierSide.has(id)) fail(`Frasier's side is missing bridge person ${id}`);
}
for (const id of ["I7", "I10"]) {
  if (frasierSide.has(id)) fail(`Frasier's side crossed into Sammy's ancestry at ${id}`);
}
if (!frasierSide.has("I513")) fail("Frasier's side is missing Meghan, Zachary's wife");

const pamelaFocus = layoutFocus(data, "I297", true);
if (!pamelaFocus.visibleIds.has("I30")) fail("Focus on Pamela does not show Patricia");

console.log(`rendered nodes ${everyone.nodes.length} == ${expected} people`);
console.log(`Sammy's side ${sammySide.size}`);
console.log(`Frasier's side ${frasierSide.size}`);
console.log(`Sammy's side collapsed ${sammyCollapsed.nodes.length}`);
console.log(`Frasier's side collapsed ${frasierCollapsed.nodes.length}`);
