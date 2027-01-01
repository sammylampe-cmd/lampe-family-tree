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

const pamelaBranch = ["I297", "I515", "I403", "I33", "I55", "I56", "I402", "I370", "I371", "I298", "I60", "I78", "I415"];
for (const id of pamelaBranch) {
  if (!everyone.visibleIds.has(id)) fail(`Expand all is missing ${id}`);
}

const opened = layoutTree(data, {
  filter: "all",
  openBranches: new Set(["Laviage / Nathan"]),
  openFamilies: new Set(),
});
for (const id of ["I297", "I515", "I403", "I33", "I55", "I56", "I402", "I370", "I371", "I298"]) {
  if (!opened.visibleIds.has(id)) fail(`Opening Laviage / Nathan still hides ${id}`);
}

const walk = [
  ["I297", "I515"],
  ["I515", "I56"],
  ["I56", "I78"],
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
if (!frasierSide.has("I513")) fail("Frasier's side is missing Megan, Zachary's wife");
const megan = people.find((person) => person.id === "I513");
if (megan?.shortName !== "Megan" || megan.profileName !== "Megan Weisz") {
  fail(`I513 should be Megan Weisz, found ${megan?.profileName ?? "missing"}`);
}
const marla = people.find((person) => person.id === "I86");
if (marla?.displayName !== "Marla Cooper" || marla.profileName !== "Marla Cooper") {
  fail(`I86 should be Marla Cooper, found ${marla?.displayName ?? "missing"} / ${marla?.profileName ?? "missing"}`);
}
if (people.length !== 524) fail(`Expected 524 people, found ${people.length}`);
const justin = people.find((person) => person.id === "I520");
const jackson = people.find((person) => person.id === "I521");
const macie = people.find((person) => person.id === "I522");
const steve = people.find((person) => person.id === "I523");
const jamie = people.find((person) => person.id === "I524");
const debbie = people.find((person) => person.id === "I525");
if (justin?.profileName !== "Justin Cooper" || !justin.parentIds.includes("I86") || !justin.parentIds.includes("I523")) {
  fail("Justin Cooper I520 should be the son of Marla Cooper and Steve Cooper");
}
if (!justin?.spouseIds.includes("I524")) fail("Justin Cooper I520 should be married to Jamie Lee Cooper");
if (jackson?.profileName !== "Jackson Cooper" || !jackson.parentIds.includes("I520") || !jackson.parentIds.includes("I524")) {
  fail("Jackson Cooper I521 should be the son of Justin Cooper and Jamie Lee Cooper");
}
if (macie?.shortName !== "Macie" || macie.displayName !== "Macie Cooper" || macie.profileName !== "Macie Evalee Cooper") {
  fail(`Macie names are ${macie?.shortName} / ${macie?.displayName} / ${macie?.profileName}`);
}
if (!macie?.parentIds.includes("I520") || !macie.parentIds.includes("I524")) {
  fail("Macie Cooper I522 should be the daughter of Justin Cooper and Jamie Lee Cooper");
}
if (steve?.profileName !== "Steve Cooper" || !steve.childIds.includes("I520")) {
  fail("Steve Cooper I523 should be Justin Cooper's father");
}
if (jamie?.profileName !== "Jamie Lee Cooper" || !jamie.childIds.includes("I521") || !jamie.childIds.includes("I522")) {
  fail("Jamie Lee Cooper I524 should be the mother of Jackson Cooper and Macie Cooper");
}
if (debbie?.profileName !== "Debbie Susman" || !debbie.parentIds.includes("I97")) {
  fail("Debbie Susman I525 should be Carol Susman's daughter");
}
for (const id of ["I86", "I520", "I521", "I522", "I523", "I524", "I525"]) {
  if (!everyone.visibleIds.has(id)) fail(`Expand all is missing ${id}`);
}
if (!frasierSide.has("I525")) fail("Frasier's side is missing Debbie Susman");

const pamela = people.find((person) => person.id === "I297");
if (!pamela?.parentIds.includes("I515") || !pamela.parentIds.includes("I403")) {
  fail("Pamela's parents should be Marilyn I515 and Bill I403");
}
if (pamela.parentIds.includes("I30")) fail("Pamela should not be listed as Patricia's child");
const pamelaFocus = layoutFocus(data, "I297", true);
if (!pamelaFocus.visibleIds.has("I515") || !pamelaFocus.visibleIds.has("I403")) {
  fail("Focus on Pamela does not show Marilyn and Bill");
}
if (pamelaFocus.visibleIds.has("I30")) fail("Focus on Pamela should not show Patricia as a parent");

const eliFocus = layoutFocus(data, "I55", true);
if (!eliFocus.visibleIds.has("I33") || !eliFocus.visibleIds.has("I515")) {
  fail("Focus on Eli does not show Elaine and Marilyn");
}
const libbyFocus = layoutFocus(data, "I56", true);
if (!libbyFocus.visibleIds.has("I33") || !libbyFocus.visibleIds.has("I515")) {
  fail("Focus on Libby does not show Elaine and Marilyn");
}
if (!frasierLayout.visibleIds.has("I33") || !frasierLayout.visibleIds.has("I515")) {
  fail("Frasier's expanded side is missing Elaine or Marilyn");
}

const brooks = people.find((person) => person.id === "I1");
const lottie = people.find((person) => person.id === "I2");
const irv = people.find((person) => person.id === "I466");
const wendy = people.find((person) => person.id === "I471");
if (brooks?.shortName !== "Brooks" || brooks.displayName !== "Brooks" || brooks.profileName !== "Brooks David Lampe") {
  fail(`Brooks names are ${brooks?.shortName} / ${brooks?.displayName} / ${brooks?.profileName}`);
}
if (lottie?.shortName !== "Lottie" || lottie.displayName !== "Lottie" || lottie.profileName !== "Lottie Isabella Lampe") {
  fail(`Lottie names are ${lottie?.shortName} / ${lottie?.displayName} / ${lottie?.profileName}`);
}
if (!irv || irv.displayName.includes("Leonard") || !irv.profileName.includes("Leonard")) {
  fail(`Irv names are ${irv?.displayName} / ${irv?.profileName}`);
}
if (!wendy || wendy.displayName.includes("Jane") || !wendy.profileName.includes("Jane")) {
  fail(`Wendy names are ${wendy?.displayName} / ${wendy?.profileName}`);
}
for (const person of people) {
  if (!person.middleName) continue;
  if (person.displayName.includes(person.middleName) || person.shortName.includes(person.middleName)) {
    fail(`${person.id} still shows middle name ${person.middleName} outside the profile`);
  }
  if (!person.profileName.includes(person.middleName)) {
    fail(`${person.id} profile is missing middle name ${person.middleName}`);
  }
}

console.log(`rendered nodes ${everyone.nodes.length} == ${expected} people`);
console.log(`Sammy's side ${sammySide.size}`);
console.log(`Frasier's side ${frasierSide.size}`);
console.log(`Sammy's side collapsed ${sammyCollapsed.nodes.length}`);
console.log(`Frasier's side collapsed ${frasierCollapsed.nodes.length}`);
