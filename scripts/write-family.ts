import { writeFileSync } from "node:fs";
import { loadStaticFamily } from "../src/lib/static-family";

const data = loadStaticFamily();
writeFileSync("public/family.json", JSON.stringify(data));
console.log(`wrote public/family.json (${data.people.length} people)`);
