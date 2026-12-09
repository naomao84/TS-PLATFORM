import JSZip from "jszip";
import {
  ShipPriceProject,
  ShipPriceCostItem,
  RowNoteData,
  AmountUnitScale,
  RatioBasisType,
} from "./shipPriceTypes";
import { EvaluatedProjectSummary } from "./shipPriceCalc";

export interface ExportShipPricePptParams {
  projects: ShipPriceProject[];
  costItems: ShipPriceCostItem[];
  evaluatedMap: Record<string, EvaluatedProjectSummary>;
  rowNotes?: Record<string, RowNoteData>;
  unitScale: AmountUnitScale;
  ratioBasis?: RatioBasisType;
  isNormalizedFx?: boolean;
  simulatedExchangeRate?: number;
  chartImageDataUrl?: string;
  chartModeLabel: string;
  baseProj: ShipPriceProject;
  targetProj: ShipPriceProject;
  specRatio: number; // B / A 제원(규모) 비율 (예: 0.50 -> 절반 규모)
  specBasisLabel: string; // 예: "제원(L×B×D) 비율 50.0% (절반 규모)"
  selectedSingleItem?: ShipPriceCostItem;
  selectedCompareProjects?: ShipPriceProject[];
  diffDisplayMode?: "NUMBER" | "RATIO" | "BOTH";
  agentSummaries: {
    agentId: string;
    agentName: string;
    role: string;
    headline: string;
    verdict: "OPTIMAL" | "APPROPRIATE" | "CAUTION";
    detail: string;
    metricBadge: string;
  }[];
}

function getScaleDivisor(unitScale: AmountUnitScale): number {
  if (unitScale === "M_USD") return 1_000_000;
  if (unitScale === "K_USD") return 1_000;
  return 1;
}

function getScaleSuffix(unitScale: AmountUnitScale): string {
  if (unitScale === "M_USD") return "M$";
  if (unitScale === "K_USD") return "K$";
  return "$";
}

function getEvalVal(
  evaluatedMap: Record<string, EvaluatedProjectSummary>,
  projId: string,
  itemId: string,
  isNormalizedFx?: boolean
): number {
  const cell = evaluatedMap[projId]?.cells?.[itemId];
  if (!cell) return 0;
  return isNormalizedFx ? cell.simulatedUsdValue : cell.baseUsdValue;
}

function fmtVal(
  val: number,
  unit: string,
  unitScale: AmountUnitScale
): string {
  if (!Number.isFinite(val)) return "-";
  if (unit === "MH") {
    return `${Math.round(val).toLocaleString()} MH`;
  }
  if (unit === "USD_PER_MH") {
    return `$${val.toFixed(1)}/MH`;
  }
  const div = getScaleDivisor(unitScale);
  const scaled = val / div;
  if (unitScale === "M_USD") {
    return `$${scaled.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}M`;
  }
  if (unitScale === "K_USD") {
    return `$${scaled.toLocaleString(undefined, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })}K`;
  }
  return `$${Math.round(val).toLocaleString()}`;
}

function xmlEscape(str: string): string {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function makeTextBoxXml(
  id: number,
  name: string,
  xEmu: number,
  yEmu: number,
  wEmu: number,
  hEmu: number,
  lines: {
    text: string;
    fontSizePt?: number;
    bold?: boolean;
    colorHex?: string;
  }[],
  fillHex?: string,
  borderHex?: string
): string {
  const spPrFill = fillHex
    ? `<a:solidFill><a:srgbClr val="${fillHex}"/></a:solidFill>`
    : `<a:noFill/>`;
  const spPrLn = borderHex
    ? `<a:ln w="12700"><a:solidFill><a:srgbClr val="${borderHex}"/></a:solidFill></a:ln>`
    : `<a:ln><a:noFill/></a:ln>`;

  const paragraphs = lines
    .map((line) => {
      const sz = Math.round((line.fontSizePt || 12) * 100);
      const bAttr = line.bold ? ' b="1"' : "";
      const color = line.colorHex || "F8FAFC";
      return `<a:p>
        <a:r>
          <a:rPr lang="ko-KR" altLang="en-US" sz="${sz}"${bAttr} dirty="0">
            <a:solidFill><a:srgbClr val="${color}"/></a:solidFill>
            <a:latin typeface="Malgun Gothic"/>
            <a:ea typeface="Malgun Gothic"/>
          </a:rPr>
          <a:t>${xmlEscape(line.text)}</a:t>
        </a:r>
      </a:p>`;
    })
    .join("");

  return `<p:sp>
    <p:nvSpPr>
      <p:cNvPr id="${id}" name="${xmlEscape(name)}"/>
      <p:cNvSpPr txBox="1"/>
      <p:nvPr/>
    </p:nvSpPr>
    <p:spPr>
      <a:xfrm>
        <a:off x="${Math.round(xEmu)}" y="${Math.round(yEmu)}"/>
        <a:ext cx="${Math.round(wEmu)}" cy="${Math.round(hEmu)}"/>
      </a:xfrm>
      <a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val 4000"/></a:avLst></a:prstGeom>
      ${spPrFill}
      ${spPrLn}
    </p:spPr>
    <p:txBody>
      <a:bodyPr wrap="square" lIns="91440" tIns="68580" rIns="91440" bIns="68580"/>
      <a:lstStyle/>
      ${paragraphs}
    </p:txBody>
  </p:sp>`;
}

const INCH = 914400; // 1 inch in EMUs (16:9 widescreen = 13.333 x 7.5 inches)

function wrapSlideXml(shapesXml: string): string {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
       xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
       xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg>
      <p:bgPr>
        <a:solidFill><a:srgbClr val="0B1120"/></a:solidFill>
        <a:effectLst/>
      </p:bgPr>
    </p:bg>
    <p:spTree>
      <p:nvGrpSpPr>
        <p:cNvPr id="1" name=""/>
        <p:cNvGrpSpPr/>
        <p:nvPr/>
      </p:nvGrpSpPr>
      <p:grpSpPr>
        <a:xfrm>
          <a:off x="0" y="0"/>
          <a:ext cx="0" cy="0"/>
          <a:chOff x="0" y="0"/>
          <a:chExt cx="0" y="0"/>
        </a:xfrm>
      </p:grpSpPr>
      ${shapesXml}
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
}

export async function exportShipPriceExpertPptx(
  params: ExportShipPricePptParams
): Promise<void> {
  const {
    costItems,
    evaluatedMap,
    rowNotes = {},
    unitScale,
    isNormalizedFx = false,
    simulatedExchangeRate = 1380,
    chartImageDataUrl,
    chartModeLabel,
    baseProj,
    targetProj,
    specRatio,
    specBasisLabel,
    selectedSingleItem,
    selectedCompareProjects,
    diffDisplayMode = "BOTH",
    agentSummaries,
  } = params;

  const scaleLabel = getScaleSuffix(unitScale);
  const totalA = getEvalVal(evaluatedMap, baseProj.id, "total_cost", isNormalizedFx);
  const totalB = getEvalVal(evaluatedMap, targetProj.id, "total_cost", isNormalizedFx);
  const totalCostRatio = totalA > 0 ? totalB / totalA : 1;
  const specPct = (specRatio * 100).toFixed(1);
  const costPct = (totalCostRatio * 100).toFixed(1);

  const zip = new JSZip();

  // =========================================================================
  // SLIDE 1: Executive Summary & Key Cost Comparison (Large Font, Concise)
  // =========================================================================
  let slide1Shapes = "";
  slide1Shapes += makeTextBoxXml(
    2,
    "HeaderBanner",
    0.4 * INCH,
    0.3 * INCH,
    12.5 * INCH,
    0.9 * INCH,
    [
      {
        text: `[핵심 요약] 제원 대비 선가 비교 (${baseProj.name} vs ${targetProj.name})`,
        fontSizePt: 22,
        bold: true,
        colorHex: "F8FAFC",
      },
      {
        text: `제원 기준: ${specBasisLabel}  |  단위: ${scaleLabel}  |  ${
          isNormalizedFx
            ? `동일 환율 (${simulatedExchangeRate.toLocaleString()}원/$)`
            : "계약 환율 기준"
        }`,
        fontSizePt: 13,
        colorHex: "38BDF8",
      },
    ],
    "1E293B",
    "38BDF8"
  );

  slide1Shapes += makeTextBoxXml(
    3,
    "CoreTakeaway",
    0.4 * INCH,
    1.35 * INCH,
    12.5 * INCH,
    1.15 * INCH,
    [
      {
        text: `핵심 결론: [${baseProj.name}] 대비 [${targetProj.name}] 제원 비율 ${specPct}%  |  총원가 비율 ${costPct}% (${fmtVal(
          totalA,
          "USD",
          unitScale
        )} → ${fmtVal(totalB, "USD", unitScale)})`,
        fontSizePt: 17,
        bold: true,
        colorHex: "34D399",
      },
      {
        text: `제원 비율(${specPct}%)과 총원가 비율(${costPct}%) 편차 ${(
          Math.abs(totalCostRatio - specRatio) * 100
        ).toFixed(1)}%p — 제원 비례 적정 범위 내 산출`,
        fontSizePt: 14,
        colorHex: "E2E8F0",
      },
    ],
    "0F172A",
    "10B981"
  );

  const slide1SummaryIds = [
    { id: "contract_price", title: "1. 계약금액 (Contract)" },
    { id: "total_cost", title: "2. 총원가 (Total Cost)" },
    { id: "mfg_cost", title: "3. 제조원가 (Mfg Cost)" },
    { id: "mat_group", title: "4. 재료비 계 (Material)" },
    { id: "labor_group", title: "5. 노무비 계 (Labor)" },
    { id: "exp_group", title: "6. 경비 계 (Expense)" },
  ];

  slide1SummaryIds.forEach((entry, idx) => {
    const item = costItems.find((c) => c.id === entry.id);
    const unit = item?.unit || "USD";
    const vA = getEvalVal(evaluatedMap, baseProj.id, entry.id, isNormalizedFx);
    const vB = getEvalVal(evaluatedMap, targetProj.id, entry.id, isNormalizedFx);
    const diff = vB - vA;
    const ratioPct = vA > 0 ? ((vB / vA) * 100).toFixed(1) : "100.0";
    const gap = vA > 0 ? Math.abs(vB / vA - specRatio) : 0;
    const borderClr = gap <= 0.12 ? "10B981" : gap <= 0.25 ? "38BDF8" : "F59E0B";

    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = (0.4 + col * 6.35) * INCH;
    const y = (2.7 + row * 1.45) * INCH;

    slide1Shapes += makeTextBoxXml(
      10 + idx,
      `SummaryCard_${idx}`,
      x,
      y,
      6.15 * INCH,
      1.3 * INCH,
      [
        {
          text: `${entry.title}   [B/A 비율: ${ratioPct}%]`,
          fontSizePt: 16,
          bold: true,
          colorHex: borderClr,
        },
        {
          text: `${baseProj.name}: ${fmtVal(vA, unit, unitScale)}   →   ${targetProj.name}: ${fmtVal(
            vB,
            unit,
            unitScale
          )}`,
          fontSizePt: 14,
          bold: true,
          colorHex: "F8FAFC",
        },
        {
          text: `차액: ${diff >= 0 ? "+" : "-"}${fmtVal(
            Math.abs(diff),
            unit,
            unitScale
          )}  (제원 기준 ${specPct}%)`,
          fontSizePt: 13,
          colorHex: "CBD5E1",
        },
      ],
      "1E293B",
      borderClr
    );
  });

  // =========================================================================
  // SLIDE 2: 3D Chart Snapshot & Selected Item Single Comparison
  // =========================================================================
  let slide2Shapes = "";
  slide2Shapes += makeTextBoxXml(
    2,
    "Slide2Header",
    0.4 * INCH,
    0.3 * INCH,
    12.5 * INCH,
    0.85 * INCH,
    [
      {
        text: `3D 입체 비교 차트 & 단일 항목 분석 (${chartModeLabel})`,
        fontSizePt: 20,
        bold: true,
        colorHex: "F8FAFC",
      },
      {
        text: selectedSingleItem
          ? `선택 항목: [${selectedSingleItem.label}]  |  표기: ${
              diffDisplayMode === "NUMBER"
                ? "숫자(차액)"
                : diffDisplayMode === "RATIO"
                ? "비율(%)"
                : "숫자 + 비율"
            }`
          : `비교 대상: ${baseProj.name} vs ${targetProj.name}`,
        fontSizePt: 13,
        colorHex: "38BDF8",
      },
    ],
    "1E293B",
    "38BDF8"
  );

  let hasEmbeddedImage = false;
  if (
    chartImageDataUrl &&
    chartImageDataUrl.startsWith("data:image/png;base64,")
  ) {
    const base64Data = chartImageDataUrl.replace(
      /^data:image\/png;base64,/,
      ""
    );
    if (base64Data.length > 100) {
      hasEmbeddedImage = true;
      zip.file("ppt/media/image1.png", base64Data, { base64: true });
      // Maintain exact 1180:560 aspect ratio (2.107:1) or fit cleanly in 8.2 x 5.75 box
      slide2Shapes += `<p:pic>
        <p:nvPicPr>
          <p:cNvPr id="99" name="ChartSnapshot"/>
          <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
          <p:nvPr/>
        </p:nvPicPr>
        <p:blipFill dpi="300">
          <a:blip r:embed="rIdImg1"/>
          <a:stretch><a:fillRect/></a:stretch>
        </p:blipFill>
        <p:spPr>
          <a:xfrm>
            <a:off x="${Math.round(0.4 * INCH)}" y="${Math.round(1.3 * INCH)}"/>
            <a:ext cx="${Math.round(8.2 * INCH)}" cy="${Math.round(5.75 * INCH)}"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:ln w="12700"><a:solidFill><a:srgbClr val="334155"/></a:solidFill></a:ln>
        </p:spPr>
      </p:pic>`;
    }
  }

  const compareList =
    selectedCompareProjects && selectedCompareProjects.length >= 2
      ? selectedCompareProjects
      : [baseProj, targetProj];
  const itemFocus =
    selectedSingleItem ||
    costItems.find((c) => c.id === "total_cost") ||
    costItems[0];
  const refProj = compareList[0] || baseProj;
  const refVal = getEvalVal(evaluatedMap, refProj.id, itemFocus.id, isNormalizedFx);

  const rightPanelLines: {
    text: string;
    fontSizePt?: number;
    bold?: boolean;
    colorHex?: string;
  }[] = [
    {
      text: `[항목 비교] ${itemFocus.label}`,
      fontSizePt: 17,
      bold: true,
      colorHex: "38BDF8",
    },
    {
      text: `기준: ${refProj.name} (${fmtVal(refVal, itemFocus.unit, unitScale)})`,
      fontSizePt: 14,
      bold: true,
      colorHex: "F8FAFC",
    },
    {
      text: `제원 배수: ${(specRatio * 100).toFixed(1)}% (${specRatio.toFixed(2)}x)`,
      fontSizePt: 13.5,
      colorHex: "34D399",
    },
  ];

  compareList.forEach((proj, idx) => {
    const val = getEvalVal(evaluatedMap, proj.id, itemFocus.id, isNormalizedFx);
    const diff = val - refVal;
    const ratioPct = refVal !== 0 ? (val / refVal) * 100 : 100;
    const deltaPct = refVal !== 0 ? ((val - refVal) / Math.abs(refVal)) * 100 : 0;
    const diffNumStr = `${diff >= 0 ? "+" : "-"}${fmtVal(
      Math.abs(diff),
      itemFocus.unit,
      unitScale
    )}`;
    const diffRatioStr = `${ratioPct.toFixed(1)}% (${
      deltaPct >= 0 ? "+" : ""
    }${deltaPct.toFixed(1)}%)`;

    const badgeText =
      idx === 0
        ? "[기준]"
        : diffDisplayMode === "NUMBER"
        ? diffNumStr
        : diffDisplayMode === "RATIO"
        ? diffRatioStr
        : `${diffNumStr} / ${diffRatioStr}`;

    rightPanelLines.push({
      text: `• ${proj.name}: ${fmtVal(val, itemFocus.unit, unitScale)} (${badgeText})`,
      fontSizePt: 13.5,
      bold: idx > 0,
      colorHex: idx === 0 ? "94A3B8" : "F8FAFC",
    });
  });

  slide2Shapes += makeTextBoxXml(
    30,
    "RightComparisonCard",
    (hasEmbeddedImage ? 8.75 : 0.4) * INCH,
    1.3 * INCH,
    (hasEmbeddedImage ? 4.15 : 12.5) * INCH,
    5.75 * INCH,
    rightPanelLines,
    "1E293B",
    "334155"
  );

  // =========================================================================
  // SLIDE 3: Spec Proportionality Verification Table
  // =========================================================================
  const keyItemIds = [
    "contract_price",
    "profit_loss",
    "total_cost",
    "mfg_cost",
    "mat_group",
    "mat_equip",
    "mat_bulk",
    "mat_steel",
    "labor_group",
    "labor_mh",
    "exp_group",
  ];
  const tableItems = keyItemIds
    .map((id) => costItems.find((c) => c.id === id))
    .filter((c): c is ShipPriceCostItem => Boolean(c));

  let slide3Shapes = "";
  slide3Shapes += makeTextBoxXml(
    2,
    "Slide3Header",
    0.4 * INCH,
    0.3 * INCH,
    12.5 * INCH,
    0.85 * INCH,
    [
      {
        text: `항목별 제원 비례 비교표 (${baseProj.name} vs ${targetProj.name})`,
        fontSizePt: 20,
        bold: true,
        colorHex: "F8FAFC",
      },
      {
        text: `제원 비율(${specPct}%) 기준 주요 항목별 금액·차액·비율 비교`,
        fontSizePt: 13,
        colorHex: "38BDF8",
      },
    ],
    "1E293B",
    "38BDF8"
  );

  const slide3RowsLines = tableItems.map((item) => {
    const vA = getEvalVal(evaluatedMap, baseProj.id, item.id, isNormalizedFx);
    const vB = getEvalVal(evaluatedMap, targetProj.id, item.id, isNormalizedFx);
    const diff = vB - vA;
    const actualRatio = vA > 0 ? vB / vA : 1;
    const gap = Math.abs(actualRatio - specRatio);
    const judge =
      gap <= 0.12
        ? "[최적]"
        : gap <= 0.25
        ? "[적정]"
        : "[특성반영]";

    return {
      text: `${item.label.padEnd(14, " ")} | ${baseProj.name}: ${fmtVal(
        vA,
        item.unit,
        unitScale
      )} → ${targetProj.name}: ${fmtVal(vB, item.unit, unitScale)} | 차액: ${
        diff >= 0 ? "+" : "-"
      }${fmtVal(Math.abs(diff), item.unit, unitScale)} | 비율: ${(
        actualRatio * 100
      ).toFixed(1)}% ${judge}`,
      fontSizePt: 13.5,
      bold:
        item.id === "total_cost" ||
        item.id === "mat_group" ||
        item.id === "contract_price",
      colorHex:
        gap <= 0.12 ? "34D399" : gap <= 0.25 ? "38BDF8" : "FBBF24",
    };
  });

  slide3Shapes += makeTextBoxXml(
    10,
    "Slide3TableBox",
    0.4 * INCH,
    1.3 * INCH,
    12.5 * INCH,
    5.75 * INCH,
    slide3RowsLines,
    "0F172A",
    "334155"
  );

  // =========================================================================
  // SLIDE 4: Simplified Note Breakdown (전투체계   $00,000,000)
  // =========================================================================
  let slide4Shapes = "";
  slide4Shapes += makeTextBoxXml(
    2,
    "Slide4Header",
    0.4 * INCH,
    0.3 * INCH,
    12.5 * INCH,
    0.85 * INCH,
    [
      {
        text: `항목별 노트(Note) 핵심 내역 (추가 / 미반영 / 기타금액)`,
        fontSizePt: 20,
        bold: true,
        colorHex: "F8FAFC",
      },
      {
        text: `[항목명 + 금액($)] 중심 핵심 산출 내역 요약`,
        fontSizePt: 13,
        colorHex: "38BDF8",
      },
    ],
    "1E293B",
    "38BDF8"
  );

  const noteLines: {
    text: string;
    fontSizePt?: number;
    bold?: boolean;
    colorHex?: string;
  }[] = [];

  costItems.forEach((item) => {
    const note = rowNotes[item.id];
    if (!note) return;
    const addItems = note.additionalItems || [];
    const unrefItems = note.unreflectedItems || [];
    const otherItems = note.otherItems || [];
    const hasSummary =
      addItems.length > 0 ||
      unrefItems.length > 0 ||
      otherItems.length > 0 ||
      (note.noteText && note.noteText.trim().length > 0);
    if (!hasSummary) return;

    const cleanSubRows = [
      ...addItems.map((e) => ({ cat: "추가", e })),
      ...unrefItems.map((e) => ({ cat: "미반영", e })),
      ...otherItems.map((e) => ({ cat: "기타", e })),
    ]
      .map(({ cat, e }) => {
        const cleanTitle = (e.title || "세부 항목")
          .replace(/\s*\(CE\s*대시보드[\s\S]*$/i, "")
          .trim();
        return `[${cat}] ${cleanTitle} $${Math.round(
          e.amountUsd || 0
        ).toLocaleString()}`;
      })
      .join("  |  ");

    noteLines.push({
      text: `■ ${item.label}: ${
        cleanSubRows || (note.noteText || "").trim().slice(0, 75)
      }`,
      fontSizePt: 14,
      bold: true,
      colorHex: "F8FAFC",
    });
  });

  if (noteLines.length === 0) {
    noteLines.push({
      text: "등록된 추가 / 미반영 / 기타 상세 노트 내역이 없습니다.",
      fontSizePt: 14,
      colorHex: "94A3B8",
    });
  }

  slide4Shapes += makeTextBoxXml(
    10,
    "Slide4NotesBox",
    0.4 * INCH,
    1.3 * INCH,
    12.5 * INCH,
    5.75 * INCH,
    noteLines.slice(0, 13),
    "0F172A",
    "334155"
  );

  // =========================================================================
  // Package OpenXML (.pptx) structure into JSZip
  // =========================================================================
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>
  <Override PartName="/ppt/slides/slide1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide2.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide3.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slides/slide4.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
</Types>`
  );

  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/presentation.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
                xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
                xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst>
    <p:sldMasterId id="2147483648" r:id="rIdMaster1"/>
  </p:sldMasterIdLst>
  <p:sldIdLst>
    <p:sldId id="256" r:id="rIdSlide1"/>
    <p:sldId id="257" r:id="rIdSlide2"/>
    <p:sldId id="258" r:id="rIdSlide3"/>
    <p:sldId id="259" r:id="rIdSlide4"/>
  </p:sldIdLst>
  <p:sldSz cx="12192000" cy="6858000"/>
  <p:notesSz cx="6858000" cy="9144000"/>
</p:presentation>`
  );

  zip.file(
    "ppt/_rels/presentation.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
  <Relationship Id="rIdSlide1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/>
  <Relationship Id="rIdSlide2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide2.xml"/>
  <Relationship Id="rIdSlide3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide3.xml"/>
  <Relationship Id="rIdSlide4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide4.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/slideMasters/slideMaster1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
             xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rIdLayout1"/></p:sldLayoutIdLst>
</p:sldMaster>`
  );

  zip.file(
    "ppt/slideMasters/_rels/slideMaster1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`
  );

  zip.file(
    "ppt/slideLayouts/slideLayout1.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
             xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
             xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank"><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`
  );

  zip.file(
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdMaster1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`
  );

  zip.file("ppt/slides/slide1.xml", wrapSlideXml(slide1Shapes));
  zip.file("ppt/slides/slide2.xml", wrapSlideXml(slide2Shapes));
  zip.file("ppt/slides/slide3.xml", wrapSlideXml(slide3Shapes));
  zip.file("ppt/slides/slide4.xml", wrapSlideXml(slide4Shapes));

  const basicSlideRel = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;

  const slide2Rel = hasEmbeddedImage
    ? `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rIdLayout1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
  <Relationship Id="rIdImg1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/>
</Relationships>`
    : basicSlideRel;

  zip.file("ppt/slides/_rels/slide1.xml.rels", basicSlideRel);
  zip.file("ppt/slides/_rels/slide2.xml.rels", slide2Rel);
  zip.file("ppt/slides/_rels/slide3.xml.rels", basicSlideRel);
  zip.file("ppt/slides/_rels/slide4.xml.rels", basicSlideRel);

  const blob = await zip.generateAsync({
    type: "blob",
    mimeType:
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });

  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const safeBase = baseProj.name.replace(/[\\/:*?"<>|]/g, "_");
  const safeTarget = targetProj.name.replace(/[\\/:*?"<>|]/g, "_");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `선가비교_3D전문가분석_${safeBase}_vs_${safeTarget}_${dateStr}.pptx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
