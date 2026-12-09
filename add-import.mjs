import fs from "fs";
const file = "src/components/Spreadsheet.tsx";
let code = fs.readFileSync(file, "utf8");

const replacement = "import {";
const newCode = "import { ListOrdered, ";

code = code.replace(replacement, newCode);
fs.writeFileSync(file, code);
