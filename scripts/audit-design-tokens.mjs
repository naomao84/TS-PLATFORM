#!/usr/bin/env node
/**
 * Zero-Dependency Offline Design Token Governance Auditor
 * Uses only Node.js built-in modules (fs, path, url) for air-gapped / offline builds.
 *
 * Usage: npm run ui:audit
 * Exit code: 0 (PASS, 0 violations) | 1 (FAIL, >= 1 violations)
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT_DIR, "src");
const TOKENS_CSS_PATH = path.join(SRC_DIR, "styles", "tokens.css");
const INDEX_CSS_PATH = path.join(SRC_DIR, "index.css");
const ROOT_HTML_FILES = ["index.html", "hulloutf.html", "pdf.html"];

/**
 * Rule 7 Allowlist: Files containing domain-data colors (CAD/PDF markup, ExcelJS export ARGB/HEX,
 * user cell color pickers, Canvas 2D chart fallbacks, theme color mapping tables).
 * Even inside allowlisted files, Tailwind UI-chrome arbitrary HEX (e.g. bg-[#123456] outside swatch previews)
 * is still audited unless marked with `ui-audit-allow-hex`.
 */
const DATA_HEX_ALLOWLIST = new Set([
  "src/HullOutfApp.tsx", // Default user avatar color data
  "src/components/CEDashboard.tsx", // User-selectable column accent/fill swatch palette
  "src/components/ExcelSmartSyncModal.tsx", // Excel cell fill/text highlight swatch palette
  "src/components/ShipInfoDashboard.tsx", // User-selectable row text color swatch palette
  "src/components/ShipPriceComparisonDashboard.tsx", // User-selectable column fill/text swatch palette
  "src/components/Spreadsheet.tsx", // ExcelJS export & user cell background/text palette
  "src/components/ga/CalibrationModal.tsx", // CAD SVG crosshair & dimension vector overlay
  "src/components/ga/GACanvas.tsx", // CAD 2D canvas markup & dimension stroke colors
  "src/components/ga/GALayoutModal.tsx", // G/A discipline layout color palette data
  "src/components/ga/GANoteModal.tsx", // G/A issue status & stroke color picker palette
  "src/components/ga/gaStorage.ts", // G/A default discipline layout seed colors
  "src/components/ga/gaTypes.ts", // G/A layout default palette constants
  "src/components/pocketplan/pocketPlanAgents.ts", // PocketPlan compartment category data colors
  "src/components/pocketplan/pocketPlanStorage.ts", // PocketPlan compartment seed data colors
  "src/components/pocketplan/pocketPlanTypes.ts", // PocketPlan compartment palette schema
  "src/components/shipinfo/shipInfoExcelExport.ts", // ExcelJS workbook ARGB/HEX styles
  "src/components/shipprice/ShipPriceExpertChartWidget.tsx", // 3D Canvas / PPTX resolved HEX fallback defaults
  "src/components/shipprice/shipPriceExcelExport.ts", // ExcelJS workbook ARGB/HEX styles
  "src/utils/excelThreeWayMerge.ts", // Excel diff highlight cell colors
  "src/utils/themeColorAdapter.ts", // Legacy user-stored cell HEX light/dark adaptation map
]);

const RULE_META = [
  { id: "R1_DEFAULT_TW_PALETTE", label: "기본 Tailwind 유채/무채/흑백 팔레트" },
  { id: "R2_ARBITRARY_PX_TEXT", label: "임의 픽셀 타이포 (text-[...px])" },
  { id: "R3_FORBIDDEN_WEIGHT", label: "금지 폰트 두께 (thin/light/extrabold/black)" },
  { id: "R4_VAR_SLASH_OPACITY", label: "비유효 [var(--...)]/opacity 구문" },
  { id: "R5_UNREGISTERED_CLASS", label: "미등록 *-status-* / brand-* 클래스" },
  { id: "R6_UNDEFINED_CSS_VAR", label: "tokens.css 미정의 var(--...) 참조" },
  { id: "R7_UI_CHROME_HEX", label: "허용 목록 외 UI 크롬 인라인 HEX" },
];

const RE_DEFAULT_TW =
  /\b(?:bg|text|border|ring|from|to|via|divide|decoration|accent|fill|stroke|placeholder|shadow)-(?:(?:slate|zinc|gray|neutral|stone|red|rose|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink)-\d+|white|black)(?:\/\d+)?\b/g;
const RE_ARBITRARY_PX_TEXT = /\btext-\[\d+(?:\.\d+)?px\]/g;
const RE_FORBIDDEN_WEIGHT = /\bfont-(?:thin|extralight|light|extrabold|black)\b/g;
const RE_VAR_SLASH_OPACITY = /\[var\(--[^)]+\)\]\/\d+/g;
const RE_BAD_STATUS_CLASS = /\b(?:bg|text|border|ring|from|to|via)-status-(?:success|warning|danger|info)(?:-[a-z0-9-]+)?\b/g;
const RE_BRAND_CLASS = /\b(?:bg|text|border|ring|from|to|via|fill|stroke|placeholder|divide)-(brand-[a-z0-9-]+)\b/g;
const RE_VAR_REF = /var\(\s*(--[a-zA-Z0-9_-]+)/g;
const RE_HEX_LITERAL = /#[0-9a-fA-F]{3,8}\b/g;
const RE_TW_CHROME_HEX = /\b(?:bg|text|border|ring|from|to|via)-\[#[0-9a-fA-F]{3,8}\](?:\/\d+)?/g;

function walkDir(dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkDir(fullPath, acc);
    } else if (/\.(tsx|ts|css)$/.test(entry.name)) {
      acc.push(fullPath);
    }
  }
  return acc;
}

function collectTokenDefinitions() {
  const definedVars = new Set();
  const definedThemeColors = new Set();

  for (const cssPath of [TOKENS_CSS_PATH, INDEX_CSS_PATH]) {
    if (!fs.existsSync(cssPath)) continue;
    const raw = fs.readFileSync(cssPath, "utf8");
    for (const m of raw.matchAll(/(--[a-zA-Z0-9_-]+)\s*:/g)) {
      definedVars.add(m[1]);
    }
    for (const m of raw.matchAll(/--color-([a-zA-Z0-9_-]+)\s*:/g)) {
      definedThemeColors.add(m[1]);
    }
  }
  return { definedVars, definedThemeColors };
}

function stripLineComments(line, isCss) {
  if (isCss) {
    return line.replace(/\/\*[\s\S]*?\*\//g, "");
  }
  // Strip trailing // comments only when not inside http:// or https://
  return line.replace(/(^|[^:])\/\/.*$/, "$1").replace(/\/\*[\s\S]*?\*\//g, "");
}

function auditFile(absPath, relPath, definedVars, definedThemeColors) {
  const violations = [];
  const raw = fs.readFileSync(absPath, "utf8");
  const lines = raw.split(/\r?\n/);
  const isCss = relPath.endsWith(".css");
  const isIndexCss = relPath === "src/index.css";
  const isHexAllowlisted = DATA_HEX_ALLOWLIST.has(relPath);

  let inBlockComment = false;
  let ignoreNextHex = false;

  for (let i = 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const origLine = lines[i];

    // Track multi-line /* ... */ comments
    if (inBlockComment) {
      if (origLine.includes("*/")) inBlockComment = false;
      continue;
    }
    if (/^\s*\/\*/.test(origLine) && !origLine.includes("*/")) {
      inBlockComment = true;
      continue;
    }

    const hasHexGuard =
      origLine.includes("ui-audit-allow-hex") || ignoreNextHex;
    ignoreNextHex = origLine.includes("ui-audit-allow-hex-next-line");

    const clean = stripLineComments(origLine, isCss);
    if (!clean.trim()) continue;

    // Rule 1: Default Tailwind color palettes (chromatic + neutral + white/black)
    for (const m of clean.matchAll(RE_DEFAULT_TW)) {
      violations.push({
        rule: "R1_DEFAULT_TW_PALETTE",
        file: relPath,
        line: lineNo,
        match: m[0],
      });
    }

    // Rule 2: Arbitrary px font sizes (skip external rich-text safety-net selectors in src/index.css)
    if (!isIndexCss) {
      for (const m of clean.matchAll(RE_ARBITRARY_PX_TEXT)) {
        violations.push({
          rule: "R2_ARBITRARY_PX_TEXT",
          file: relPath,
          line: lineNo,
          match: m[0],
        });
      }
    }

    // Rule 3: Forbidden font weights
    for (const m of clean.matchAll(RE_FORBIDDEN_WEIGHT)) {
      violations.push({
        rule: "R3_FORBIDDEN_WEIGHT",
        file: relPath,
        line: lineNo,
        match: m[0],
      });
    }

    // Rule 4: Invalid [var(--...)]/opacity syntax
    for (const m of clean.matchAll(RE_VAR_SLASH_OPACITY)) {
      violations.push({
        rule: "R4_VAR_SLASH_OPACITY",
        file: relPath,
        line: lineNo,
        match: m[0],
      });
    }

    // Rule 5: Unregistered *-status-* or brand-* classes
    for (const m of clean.matchAll(RE_BAD_STATUS_CLASS)) {
      violations.push({
        rule: "R5_UNREGISTERED_CLASS",
        file: relPath,
        line: lineNo,
        match: m[0],
      });
    }
    for (const m of clean.matchAll(RE_BRAND_CLASS)) {
      if (!definedThemeColors.has(m[1])) {
        violations.push({
          rule: "R5_UNREGISTERED_CLASS",
          file: relPath,
          line: lineNo,
          match: m[0],
        });
      }
    }

    // Rule 6: Undefined CSS variable references
    for (const m of clean.matchAll(RE_VAR_REF)) {
      if (!definedVars.has(m[1])) {
        violations.push({
          rule: "R6_UNDEFINED_CSS_VAR",
          file: relPath,
          line: lineNo,
          match: `var(${m[1]})`,
        });
      }
    }

    // Rule 7: Inline UI chrome HEX hardcoding
    if (!hasHexGuard) {
      if (!isHexAllowlisted) {
        // Check any inline HEX literal outside allowlisted data/export/CAD files
        // Exclude URL fragments / HTML anchor href="#..." or SVG url(#...)
        const withoutAnchors = clean
          .replace(/url\(\s*['"]?#[a-zA-Z0-9_-]+['"]?\s*\)/g, "")
          .replace(/href\s*=\s*['"]#[a-zA-Z0-9_-]*['"]/g, "");
        for (const m of withoutAnchors.matchAll(RE_HEX_LITERAL)) {
          violations.push({
            rule: "R7_UI_CHROME_HEX",
            file: relPath,
            line: lineNo,
            match: m[0],
          });
        }
      } else {
        // Even in allowlisted files, forbid Tailwind arbitrary HEX UI chrome classes
        // except explicit data-swatch preview strings (`preview: "bg-[#...]"`)
        if (!/\bpreview\s*:/.test(clean)) {
          for (const m of clean.matchAll(RE_TW_CHROME_HEX)) {
            violations.push({
              rule: "R7_UI_CHROME_HEX",
              file: relPath,
              line: lineNo,
              match: m[0],
            });
          }
        }
      }
    }
  }

  return violations;
}

function main() {
  const { definedVars, definedThemeColors } = collectTokenDefinitions();

  const targets = [];
  for (const absPath of walkDir(SRC_DIR)) {
    const relPath = path.relative(ROOT_DIR, absPath).split(path.sep).join("/");
    if (relPath === "src/styles/tokens.css") continue;
    targets.push({ absPath, relPath });
  }
  for (const htmlFile of ROOT_HTML_FILES) {
    const absPath = path.join(ROOT_DIR, htmlFile);
    if (fs.existsSync(absPath)) {
      targets.push({ absPath, relPath: htmlFile });
    }
  }

  const allViolations = [];
  const countsByRule = Object.fromEntries(RULE_META.map((r) => [r.id, 0]));
  const countsByFile = new Map();

  for (const { absPath, relPath } of targets) {
    const fileViolations = auditFile(absPath, relPath, definedVars, definedThemeColors);
    if (fileViolations.length > 0) {
      countsByFile.set(relPath, fileViolations.length);
      for (const v of fileViolations) {
        allViolations.push(v);
        countsByRule[v.rule] = (countsByRule[v.rule] || 0) + 1;
      }
    }
  }

  console.log("========================================================================");
  console.log("  DESIGN TOKEN GOVERNANCE AUDIT (Zero-Dependency Offline Checker)");
  console.log("========================================================================");
  console.log(`Scanned targets : ${targets.length} files (src/** excl. tokens.css + 3 root HTML)`);
  console.log(`Defined tokens  : ${definedVars.size} CSS vars, ${definedThemeColors.size} @theme colors`);
  console.log("------------------------------------------------------------------------");
  console.log("  Rule Summary:");
  for (const r of RULE_META) {
    const cnt = countsByRule[r.id];
    const badge = cnt === 0 ? "[PASS]" : "[FAIL]";
    console.log(`  ${badge} ${r.id.padEnd(24)} ${String(cnt).padStart(4)}건  (${r.label})`);
  }
  console.log("------------------------------------------------------------------------");

  if (allViolations.length > 0) {
    console.log("  Violations by File:");
    for (const [file, cnt] of countsByFile.entries()) {
      console.log(`   - ${file}: ${cnt}건`);
    }
    console.log("\n  First 30 Violation Details:");
    for (const v of allViolations.slice(0, 30)) {
      console.log(`   [${v.rule}] ${v.file}:${v.line} -> ${v.match}`);
    }
    console.log("========================================================================");
    console.log(`  RESULT: FAIL (${allViolations.length} total violations)`);
    console.log("========================================================================");
    process.exit(1);
  }

  console.log("  RESULT: PASS (0 violations across all 7 governance rules)");
  console.log("========================================================================");
  process.exit(0);
}

main();
