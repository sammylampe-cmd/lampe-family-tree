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
const everyoneAll = assertFullTree("Everyone", true, "all");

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
if (people.length !== 731) fail(`Expected 731 people, found ${people.length}`);
const laden = people.find((person) => person.id === "I700");
if (!laden || laden.displayName !== "Laden Strauss" || laden.side !== "frasier" || !laden.living) {
  fail("Laden Strauss I700 is missing or incomplete");
}
if (!laden?.bio?.includes("TCU") || !laden.parentIds.includes("I294") || !laden.parentIds.includes("I334") || !laden.siblingIds.includes("I295")) {
  fail("Laden Strauss is not linked to Adam, Leslie, and Lexi");
}
if (people.some((person) => person.id === "I296")) fail("The unlinked Laden stub I296 should not remain");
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

const forrest = people.find((person) => person.id === "I85");
const lisa = people.find((person) => person.id === "I14");
if (!forrest?.parentIds.includes("I84") || !forrest.parentIds.includes("I14")) {
  fail("Forrest Lipton I85 should list Bobby Lipton and Lisa (Weisz) Lipton as parents");
}
if (!lisa?.childIds.includes("I85") || !lisa.childIds.includes("I6")) {
  fail("Lisa (Weisz) Lipton I14 should list Frasier and Forrest as children");
}
if (forrest.relationship !== "Daughter of Bobby Lipton and Lisa (Weisz) Lipton; sister of Frasier Sterling (Lipton) Lampe") {
  fail(`Forrest relationship is ${forrest.relationship}`);
}
if (lisa.relationship !== "Mother of Frasier Sterling (Lipton) Lampe and Forrest Lipton; daughter of Alan Harry Berg and Harriet (Laviage) Weisz; stepdaughter of Robert Alan Weisz") {
  fail(`Lisa relationship is ${lisa.relationship}`);
}
if (!lisa.parentIds.includes("I28") || !lisa.parentIds.includes("I27") || !lisa.parentLinks.some((link) => link.id === "I25" && link.type === "step-parent")) {
  fail("Lisa should list Alan and Harriet as parents and Robert as step-parent");
}
for (const id of ["I15", "I16"]) {
  const sibling = people.find((person) => person.id === id);
  if (!sibling?.parentIds.includes("I28") || !sibling.parentIds.includes("I27") || !sibling.parentLinks.some((link) => link.id === "I25" && link.type === "step-parent")) {
    fail(`${id} should list Alan and Harriet as parents and Robert as step-parent`);
  }
}
const alan = people.find((person) => person.id === "I28");
const robert = people.find((person) => person.id === "I25");
if (!alan?.directLine) fail("Alan Harry Berg should be on the direct line");
if (robert?.directLine) fail("Robert Alan Weisz should stay off the direct line");
for (const id of ["I553", "I554", "I555", "I556", "I557", "I558", "I559", "I560", "I561", "I562", "I563", "I564", "I565", "I566", "I567"]) {
  if (!people.some((person) => person.id === id)) fail(`Missing ${id}`);
  if (!frasierSide.has(id)) fail(`Frasier's side is missing ${id}`);
}
const forrestFocus = layoutFocus(data, "I27", true);
if (!forrestFocus.visibleIds.has("I85")) fail("Focus on Harriet does not reach Forrest");

const bennett = people.find((person) => person.id === "I13");
const gershon = people.find((person) => person.id === "I71");
const jacob = people.find((person) => person.id === "I72");
const kolman = people.find((person) => person.id === "I17");
const rosemary = people.find((person) => person.id === "I458");
if (bennett?.directLine) fail("Bennett L. Rosenthal should stay off the direct line");
if (gershon?.directLine) fail("Gershon Sibel should stay off the direct line");
if (!jacob?.directLine) fail("Jacob Sibel should be on the direct line");
if (!kolman?.bio?.includes("Kalman") || !kolman.bio?.includes("Baltimore City College")) {
  fail("Kolman Lampe is missing the Kalman biography");
}
if (rosemary?.relationship !== "Daughter of Thomas Griffin and Nan Stella (O'Malley) Lampe; likely stepdaughter of Samuel H. Lampe; stepsister of Kolman M. Lampe") {
  fail(`Rosemary relationship is ${rosemary?.relationship}`);
}
if (!rosemary?.parentIds.includes("I548") || !rosemary.parentIds.includes("I322") || !rosemary.parentIds.includes("I44")) {
  fail("Rosemary Van Stone should list Thomas Griffin, Nan Lampe, and Samuel Lampe as a step-parent");
}
if (rosemary.siblingIds.includes("I17") || kolman?.siblingIds.includes("I458")) {
  fail("Rosemary Van Stone should no longer be linked as Kolman's blood sibling");
}
const reba = people.find((person) => person.id === "I456");
const samuel = people.find((person) => person.id === "I44");
const ethelLampe = people.find((person) => person.id === "I45");
if (!reba?.parentIds.includes("I44") || !reba.parentIds.includes("I45")) {
  fail("Reba Phillips should be the daughter of Samuel and Ethel Lampe");
}
if (!reba?.childIds.includes("I464") || !reba.childIds.includes("I535")) {
  fail("Reba Phillips should list Abby and Errol Phillips as children");
}
if (!samuel?.childIds.includes("I456") || !ethelLampe?.childIds.includes("I456")) {
  fail("Samuel and Ethel Lampe should list Reba as their daughter");
}
for (const id of ["I535", "I536", "I537", "I538", "I539", "I540", "I541", "I542", "I543", "I544", "I545", "I546", "I547", "I548", "I549", "I550", "I551", "I552"]) {
  if (!people.some((person) => person.id === id)) fail(`Missing ${id}`);
  if (!sammySide.has(id)) fail(`Sammy's side is missing ${id}`);
  if (!everyone.visibleIds.has(id)) fail(`Expand all is missing ${id}`);
}
const sammyExpanded = layoutTree(data, {
  filter: "sammy",
  openBranches: new Set(),
  openFamilies: new Set(),
  showEveryone: true,
  side: "sammy",
});
const sammyNodes = new Map(sammyExpanded.nodes.map((node) => [node.id, node]));
const rebaNode = sammyNodes.get("I456");
const samuelNode = sammyNodes.get("I44");
const ethelNode = sammyNodes.get("I45");
const abbyNode = sammyNodes.get("I464");
const errolNode = sammyNodes.get("I535");
if (!rebaNode || !samuelNode || !ethelNode || !abbyNode || !errolNode) {
  fail("Expanded Sammy's side is missing Reba's family or Kolman's parents");
}
if (!(rebaNode.y > samuelNode.y && rebaNode.y > ethelNode.y)) {
  fail("Reba Phillips is not below Samuel and Ethel Lampe");
}
if (!(abbyNode.y > rebaNode.y && errolNode.y > rebaNode.y)) {
  fail("Abby and Errol are not below Reba Phillips");
}
const ancestors = ["I526", "I527", "I528", "I529", "I530", "I531", "I532", "I533", "I534"] as const;
for (const id of ancestors) {
  const person = people.find((item) => item.id === id);
  if (!person?.directLine || person.side !== "sammy") fail(`${id} should be a direct Sammy-side ancestor`);
  if (!sammySide.has(id)) fail(`Sammy's side is missing ${id}`);
  if (frasierSide.has(id)) fail(`Frasier's side should not include ${id}`);
}
const direct = layoutTree(data, {
  filter: "direct",
  openBranches: new Set(),
  openFamilies: new Set(),
});
for (const id of ancestors) {
  if (!direct.visibleIds.has(id)) fail(`Direct line is missing ${id}`);
}
if (direct.visibleIds.has("I13") || direct.visibleIds.has("I71")) {
  fail("Direct line includes Bennett or Gershon");
}
const mildred = people.find((person) => person.id === "I51");
const isaac = people.find((person) => person.id === "I526");
const avraham = people.find((person) => person.id === "I533");
if (!mildred?.parentIds.includes("I526") || !mildred.parentIds.includes("I527")) {
  fail("Mildred Finifter should list Isaac and Anna Jacobs as parents");
}
if (!isaac?.parentIds.includes("I528")) fail("Isaac Jacobs should list Mordechai as his father");
if (!avraham?.childIds.includes("I72") || !avraham.childIds.includes("I71")) {
  fail("Avraham Aba Soybel should be the father of Jacob and Gershon");
}
if (!sammyCollapsed.visibleIds.has("I526") || !sammyCollapsed.visibleIds.has("I533")) {
  fail("Sammy's side collapsed view is missing the new top generations");
}

function assertExpandedLayout(label: string, layout: ReturnType<typeof layoutTree>) {
  const nodes = new Map(layout.nodes.map((node) => [node.id, node]));
  for (let i = 0; i < layout.nodes.length; i += 1) {
    for (let j = i + 1; j < layout.nodes.length; j += 1) {
      const left = layout.nodes[i];
      const right = layout.nodes[j];
      if (left.generation === right.generation && Math.abs(left.x - right.x) < 112) {
        fail(`${label}: ${left.shortName} overlaps ${right.shortName}`);
      }
    }
  }
  const span = (ids: string[]) => {
    const xs = ids.map((id) => nodes.get(id)?.x).filter((value): value is number => value != null);
    return xs.length === ids.length ? Math.max(...xs) - Math.min(...xs) : null;
  };
  const mid = (ids: string[]) => {
    const xs = ids.map((id) => nodes.get(id)?.x).filter((value): value is number => value != null);
    return xs.length === ids.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : null;
  };
  if (nodes.has("I10") && nodes.has("I11") && nodes.has("I12")) {
    const siblingSpan = span(["I10", "I11", "I12"]);
    if (siblingSpan == null || siblingSpan > 500) fail(`${label}: Sibel siblings span ${siblingSpan}`);
    const parentMid = mid(["I21", "I23"]);
    const childMid = mid(["I10", "I11", "I12"]);
    if (parentMid == null || childMid == null || Math.abs(parentMid - childMid) > 1200) {
      fail(`${label}: Sidney and Ethel are not over the Sibel siblings`);
    }
  }
  if (nodes.has("I7") && nodes.has("I10") && Math.abs((nodes.get("I7")?.x ?? 0) - (nodes.get("I10")?.x ?? 0)) > 220) {
    fail(`${label}: David Lampe is not next to Karen Sibel`);
  }
  if (nodes.has("I57") && nodes.has("I55") && nodes.has("I61")) {
    const siblingSpan = span(["I57", "I55", "I59", "I61", "I62", "I63", "I64"]);
    // Wide enough for the siblings, their spouses, and Jill's first husband.
    if (siblingSpan == null || siblingSpan > 2000) fail(`${label}: Laviage siblings span ${siblingSpan}`);
    const parentMid = mid(["I75", "I76"]);
    const childMid = mid(["I57", "I55", "I59", "I61", "I62", "I63", "I64"]);
    if (parentMid == null || childMid == null || Math.abs(parentMid - childMid) > 1400) {
      fail(`${label}: Harry and Mary are not over the Laviage siblings`);
    }
  }
  if (nodes.has("I85") && nodes.has("I84") && nodes.has("I14")) {
    const parentMid = mid(["I84", "I14"]);
    const childX = nodes.get("I85")?.x;
    if (parentMid == null || childX == null || Math.abs(childX - parentMid) > 1400) {
      fail(`${label}: Forrest is not under Bobby and Lisa`);
    }
  }
}

assertExpandedLayout("Sammy's side expanded", sammyLayout);
assertExpandedLayout("Frasier's side expanded", frasierLayout);
assertExpandedLayout("Everyone", everyone);

function assertCouples(label: string, layout: ReturnType<typeof layoutTree>) {
  const nodes = new Map(layout.nodes.map((node) => [node.id, node]));
  const gap = (left: string, right: string) => {
    const a = nodes.get(left);
    const b = nodes.get(right);
    return a && b ? Math.abs(a.x - b.x) : null;
  };
  if (nodes.has("I27") && nodes.has("I28") && nodes.has("I25")) {
    const alan = gap("I27", "I28");
    const robert = gap("I27", "I25");
    if (alan == null || alan > 170 || robert == null || robert > 170) {
      fail(`${label}: Nini is not beside Alan and Robert`);
    }
  }
  if (nodes.has("I14") && nodes.has("I15") && nodes.has("I16") && nodes.has("I27") && nodes.has("I28")) {
    const parentMid = ((nodes.get("I27")?.x ?? 0) + (nodes.get("I28")?.x ?? 0)) / 2;
    const kids = ["I14", "I15", "I16"].map((id) => nodes.get(id)?.x ?? 0);
    const childMid = (Math.min(...kids) + Math.max(...kids)) / 2;
    if (Math.abs(childMid - parentMid) > 220) fail(`${label}: Lisa, Jonathan, and Allison are not under Alan and Nini`);
  }
  if (nodes.has("I515") && nodes.has("I403") && nodes.has("I516")) {
    const bill = gap("I515", "I403");
    const daniel = gap("I515", "I516");
    if (bill == null || bill > 170 || daniel == null || daniel > 170) {
      fail(`${label}: Marilyn is not beside Bill and Daniel`);
    }
  }
}

assertCouples("Frasier's side expanded", frasierLayout);
assertCouples("Everyone", everyone);

function assertEveryoneSides(label: string, layout: ReturnType<typeof layoutTree>) {
  const nodes = new Map(layout.nodes.map((node) => [node.id, node]));
  for (const generation of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const row = layout.nodes.filter((node) => node.generation === generation && node.side !== "both").sort((a, b) => a.x - b.x);
    let seenFrasier = false;
    for (const node of row) {
      if (node.side === "frasier") seenFrasier = true;
      if (node.side === "sammy" && seenFrasier) fail(`${label}: ${node.shortName} is mixed into Frasier's side`);
    }
  }
  const sammy = nodes.get("I3");
  const frasier = nodes.get("I6");
  if (!sammy || !frasier || !(sammy.x < frasier.x) || frasier.x - sammy.x > 170) {
    fail(`${label}: Sammy and Frasier are not the center couple`);
  }
  const brooks = nodes.get("I1");
  const lottie = nodes.get("I2");
  if (brooks && lottie && sammy && frasier) {
    const coupleMid = (sammy.x + frasier.x) / 2;
    const childMid = (brooks.x + lottie.x) / 2;
    if (Math.abs(childMid - coupleMid) > 40) fail(`${label}: Brooks and Lottie are not under Sammy and Frasier`);
  }
}

assertEveryoneSides("Everyone expanded", everyoneAll);
assertEveryoneSides(
  "Everyone collapsed",
  layoutTree(data, { filter: "all", openBranches: new Set(), openFamilies: new Set() }),
);

const billMarriage = data.families.find((family) => family.id === "F164");
const alanMarriage = data.families.find((family) => family.id === "F13");
if (!billMarriage?.divorced || billMarriage.divorceYear !== 1981) fail("Marilyn and Bill should be marked divorced in 1981");
if (alanMarriage?.divorced) fail("Alan and Harriet's marriage ended by death, not divorce");

console.log(`rendered nodes ${everyone.nodes.length} == ${expected} people`);
console.log(`Sammy's side ${sammySide.size}`);
console.log(`Frasier's side ${frasierSide.size}`);
console.log(`Sammy's side collapsed ${sammyCollapsed.nodes.length}`);
console.log(`Frasier's side collapsed ${frasierCollapsed.nodes.length}`);
