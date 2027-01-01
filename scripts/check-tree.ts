import { loadFamily } from "../src/lib/family-data";
import { layoutFocus, layoutTree } from "../src/lib/layout";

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

console.log(`rendered nodes ${everyone.nodes.length} == ${expected} people`);
