/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type PocketPlanCategory = 'hull' | 'machinery' | 'outfitting' | 'electric' | 'eco';

export type PocketPlanDockZone = 'top' | 'bottom' | 'left' | 'right' | 'free';

export type PocketPlanLeaderStyle = 'cad' | 'elbow' | 'straight';

export type PocketPlanHighlightBadge =
  | 'CORE_TECH'
  | 'COST_SAVING'
  | 'ECO_NEW'
  | 'OWNER_REQ'
  | 'NONE';

export type VesselClassPreset =
  | '174K_LNGC'
  | 'CONTAINER_16K'
  | 'VLCC_300K'
  | 'AMMONIA_88K'
  | 'CUSTOM';

export interface PocketPlanTargetPin {
  id: string;
  label?: string;
  x: number; // 0 ~ 100 (% of canvas width)
  y: number; // 0 ~ 100 (% of canvas height)
  leaderStyle: PocketPlanLeaderStyle;
  shoulderLength: number; // px length of horizontal CAD shoulder
}

export interface PocketPlanSpecItem {
  id: string;
  label: string;
  value: string;
  unit?: string;
}

export interface PocketPlanLinkedData {
  shipInfoKey?: string;
  requirementId?: string;
  requirementTitle?: string;
  requirementCount?: number;
  shipPriceItemName?: string;
  shipPriceDeltaText?: string;
}

export interface PocketPlanBox {
  id: string;
  indexNumber: number;
  title: string;
  subtitle?: string;
  category: PocketPlanCategory;
  dockZone: PocketPlanDockZone;
  position: {
    x: number; // 0 ~ 100 (% of canvas width, top-left of box)
    y: number; // 0 ~ 100 (% of canvas height, top-left of box)
    width: number; // px width (default 260)
  };
  targets: PocketPlanTargetPin[]; // 1:N multi-target leader nodes on ship (NO numbers on ship nodes)
  specs: PocketPlanSpecItem[]; // Concise KEY information rows displayed in large bold typography
  summary: string; // Optional internal/briefing note (hidden on canvas card for clean KEY-only focus)
  highlightBadge: PocketPlanHighlightBadge;
  linkedData?: PocketPlanLinkedData;
  style: {
    accentColor: string;
    bgOpacity: number;
    fontSize: 'sm' | 'md' | 'lg';
  };
  updatedAt?: string;
  updatedBy?: {
    id: string;
    name: string;
    department?: string;
  };
}

/**
 * Row item for the Independent Top-Left Principal Particulars Table
 * Linked directly to 호선기본정보 (ship_info) columns (spec_1, spec_2, etc.) or custom rows
 */
export interface ParticularRowItem {
  id: string;
  label: string;
  value: string;
  unit?: string;
  shipInfoColId?: string; // e.g., 'spec_1' (L.O.A), 'spec_3' (Breadth), 'spec_16' (Disp), etc.
}

export interface PrincipalParticulars {
  vesselName: string;
  vesselTypeLabel: string;
  loa: string;
  lbp: string;
  breadth: string;
  depth: string;
  designDraft: string;
  scantlingDraft: string;
  deadweight: string;
  cargoCapacity: string;
  mainEngine: string;
  serviceSpeed: string;
  classification: string;
  notation: string;
}

export interface PocketPlanSheet {
  id: string;
  title: string;
  vesselClass: VesselClassPreset;
  imageUrl: string;
  sharedDataUrl?: string;
  filePath?: string;
  fileSize?: number;
  fileName: string;
  imageScale: number; // 50 ~ 130 (% scale of central ISO image inside canvas)
  showGrid: boolean;
  showBottomParticulars: boolean;
  linkedShipInfoProjectId?: string; // ID of linked vessel row in 호선기본정보 (e.g. 'PROJ-002')
  particularRows: ParticularRowItem[]; // Row-by-row items displayed in Top-Left Independent Table
  particularTableWidth?: number;
  principalParticulars: PrincipalParticulars;
  boxes: PocketPlanBox[];
  uploadedAt: string;
}

export interface PocketPlanStore {
  version: number;
  activeSheetId: string;
  sheets: PocketPlanSheet[];
}

export interface PocketCategoryThemeMeta {
  label: string;
  shortLabel: string;
  engLabel: string;
  color: string;
  glowColor: string;
  bgSoft: string;
  borderSoft: string;
  // Purpose-built Light Mode palette (deep high-contrast ink & architectural pastel washes)
  lightColor: string;
  lightTextColor: string;
  lightHeaderStart: string;
  lightHeaderEnd: string;
  lightBadgeBg: string;
  lightBorderIdle: string;
}

export const POCKET_CATEGORY_META: Record<
  PocketPlanCategory,
  PocketCategoryThemeMeta
> = {
  hull: {
    label: '선체 · 구조 (Hull)',
    shortLabel: '선체 · 구조',
    engLabel: 'HULL & STRUCTURE',
    color: '#38bdf8',
    glowColor: 'rgba(56, 189, 248, 0.45)',
    bgSoft: 'rgba(56, 189, 248, 0.14)',
    borderSoft: 'rgba(56, 189, 248, 0.5)',
    lightColor: '#0284c7',
    lightTextColor: '#0369a1',
    lightHeaderStart: '#e0f2fe',
    lightHeaderEnd: '#f8fafc',
    lightBadgeBg: '#e0f2fe',
    lightBorderIdle: '#38bdf8',
  },
  machinery: {
    label: '기관 · 추진 (Machinery)',
    shortLabel: '기관 · 추진',
    engLabel: 'MACHINERY & PROPULSION',
    color: '#10b981',
    glowColor: 'rgba(16, 185, 129, 0.45)',
    bgSoft: 'rgba(16, 185, 129, 0.14)',
    borderSoft: 'rgba(16, 185, 129, 0.5)',
    lightColor: '#059669',
    lightTextColor: '#047857',
    lightHeaderStart: '#d1fae5',
    lightHeaderEnd: '#f8fafc',
    lightBadgeBg: '#d1fae5',
    lightBorderIdle: '#34d399',
  },
  outfitting: {
    label: '선장 · 의장 (Outfitting)',
    shortLabel: '선장 · 의장',
    engLabel: 'OUTFITTING & DECK',
    color: '#a855f7',
    glowColor: 'rgba(168, 85, 247, 0.45)',
    bgSoft: 'rgba(168, 85, 247, 0.14)',
    borderSoft: 'rgba(168, 85, 247, 0.5)',
    lightColor: '#7c3aed',
    lightTextColor: '#6d28d9',
    lightHeaderStart: '#ede9fe',
    lightHeaderEnd: '#f8fafc',
    lightBadgeBg: '#ede9fe',
    lightBorderIdle: '#a78bfa',
  },
  electric: {
    label: '전장 · 무장 · 제어 (Electric)',
    shortLabel: '전장 · 제어',
    engLabel: 'ELECTRICAL & CONTROL',
    color: '#f59e0b',
    glowColor: 'rgba(245, 158, 11, 0.45)',
    bgSoft: 'rgba(245, 158, 11, 0.14)',
    borderSoft: 'rgba(245, 158, 11, 0.5)',
    lightColor: '#d97706',
    lightTextColor: '#b45309',
    lightHeaderStart: '#fef3c7',
    lightHeaderEnd: '#f8fafc',
    lightBadgeBg: '#fef3c7',
    lightBorderIdle: '#fbbf24',
  },
  eco: {
    label: '친환경 · 화물창 (Eco/Cargo)',
    shortLabel: '친환경 · 화물',
    engLabel: 'CARGO & ECO SYSTEM',
    color: '#ec4899',
    glowColor: 'rgba(236, 72, 153, 0.45)',
    bgSoft: 'rgba(236, 72, 153, 0.14)',
    borderSoft: 'rgba(236, 72, 153, 0.5)',
    lightColor: '#db2777',
    lightTextColor: '#be185d',
    lightHeaderStart: '#fce7f3',
    lightHeaderEnd: '#f8fafc',
    lightBadgeBg: '#fce7f3',
    lightBorderIdle: '#f472b6',
  },
};

export interface PocketHighlightBadgeThemeMeta {
  label: string;
  color: string;
  lightTextColor: string;
  lightBg: string;
  lightBorder: string;
}

export const HIGHLIGHT_BADGE_META: Record<
  PocketPlanHighlightBadge,
  PocketHighlightBadgeThemeMeta
> = {
  NONE: {
    label: '표준 사양',
    color: '#94a3b8',
    lightTextColor: '#475569',
    lightBg: '#f1f5f9',
    lightBorder: '#cbd5e1',
  },
  CORE_TECH: {
    label: '핵심 사양',
    color: '#38bdf8',
    lightTextColor: '#0369a1',
    lightBg: '#e0f2fe',
    lightBorder: '#7dd3fc',
  },
  ECO_NEW: {
    label: '친환경 기술',
    color: '#10b981',
    lightTextColor: '#047857',
    lightBg: '#d1fae5',
    lightBorder: '#6ee7b7',
  },
  COST_SAVING: {
    label: '효율 극대화',
    color: '#f59e0b',
    lightTextColor: '#b45309',
    lightBg: '#fef3c7',
    lightBorder: '#fcd34d',
  },
  OWNER_REQ: {
    label: '선주 특화',
    color: '#ec4899',
    lightTextColor: '#be185d',
    lightBg: '#fce7f3',
    lightBorder: '#f9a8d4',
  },
};

/**
 * Returns theme-aware category accent, typography ink, border, and surface colors
 * so Light Mode uses purpose-built deep editorial tones rather than washed-out neon colors.
 */
export function resolvePocketCategoryPalette(
  category: PocketPlanCategory,
  isLightTheme: boolean
): {
  accent: string;
  textInk: string;
  borderIdle: string;
  headerGradient: string;
  topBarGradient: string;
  dotShadow: string;
} {
  const meta = POCKET_CATEGORY_META[category] || POCKET_CATEGORY_META.hull;
  if (isLightTheme) {
    return {
      accent: meta.lightColor,
      textInk: meta.lightTextColor,
      borderIdle: meta.lightBorderIdle,
      headerGradient: `linear-gradient(180deg, ${meta.lightHeaderStart} 0%, ${meta.lightHeaderEnd} 100%)`,
      topBarGradient: `linear-gradient(90deg, ${meta.lightColor} 0%, ${meta.color} 50%, ${meta.lightColor} 100%)`,
      dotShadow: `0 0 0 2px ${meta.lightBadgeBg}`,
    };
  }
  return {
    accent: meta.color,
    textInk: meta.color,
    borderIdle: `${meta.color}99`,
    headerGradient: `linear-gradient(180deg, ${meta.bgSoft} 0%, rgba(15,23,42,0.3) 100%)`,
    topBarGradient: `linear-gradient(90deg, ${meta.color} 0%, #ffffff 50%, ${meta.color} 100%)`,
    dotShadow: `0 0 8px ${meta.color}`,
  };
}

/**
 * Standard catalog of 호선기본정보 (ship_info) columns for 1-click row addition
 */
export const SHIP_INFO_LINKABLE_FIELDS: {
  colId: string;
  label: string;
  unit: string;
}[] = [
  { colId: 'spec_type', label: '선종 구분 (TYPE)', unit: '' },
  { colId: 'spec_1', label: '전장 (L.O.A)', unit: 'm' },
  { colId: 'spec_2', label: '수선간장 (L.B.P)', unit: 'm' },
  { colId: 'spec_3', label: '형폭 (Breadth)', unit: 'm' },
  { colId: 'spec_4', label: '형깊이 (Depth)', unit: 'm' },
  { colId: 'spec_5', label: '설계흘수 (Design d.)', unit: 'm' },
  { colId: 'spec_7', label: '구조흘수 (Scant d.)', unit: 'm' },
  { colId: 'spec_16', label: '배수량 (Disp at dd)', unit: 'ton' },
  { colId: 'spec_13', label: '경하중량 (LWT)', unit: 'ton' },
  { colId: 'spec_14', label: '재화중량 (PAYLOAD)', unit: 'ton' },
  { colId: 'spec_12', label: '화물창 용적 (Cargo Vol)', unit: 'm³' },
  { colId: 'spec_17', label: '추진체계 (Propulsion)', unit: '' },
  { colId: 'spec_19', label: '주기 출력 (Power)', unit: 'BHP' },
  { colId: 'spec_20', label: '최대 선속 (Max Speed)', unit: 'kts' },
  { colId: 'spec_21', label: '순항 선속 (Cruising)', unit: 'kts' },
  { colId: 'spec_22', label: '항속 거리 (Range)', unit: 'NM' },
  { colId: 'spec_23', label: '탑재 설비 (Hangar)', unit: '' },
];

/**
 * Generates an authentic 3D Isometric Cutaway CAD Rendering SVG for a 174,000 CBM LNG Carrier
 */
export function createSampleIsoLngVesselSvg(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1800 1000" width="1800" height="1000">
    <defs>
      <linearGradient id="hullSideGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#1e3a5f"/>
        <stop offset="55%" stop-color="#0f2744"/>
        <stop offset="100%" stop-color="#081629"/>
      </linearGradient>
      <linearGradient id="hullBottomGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#7f1d1d"/>
        <stop offset="50%" stop-color="#991b1b"/>
        <stop offset="100%" stop-color="#450a0a"/>
      </linearGradient>
      <linearGradient id="deckGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#1e293b"/>
        <stop offset="100%" stop-color="#334155"/>
      </linearGradient>
      <linearGradient id="tankCryoGrad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.52"/>
        <stop offset="100%" stop-color="#0284c7" stop-opacity="0.20"/>
      </linearGradient>
      <linearGradient id="machineryGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#10b981" stop-opacity="0.48"/>
        <stop offset="100%" stop-color="#047857" stop-opacity="0.22"/>
      </linearGradient>
      <filter id="softShadow" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="22" stdDeviation="18" flood-color="#000000" flood-opacity="0.65"/>
      </filter>
    </defs>

    <!-- Subtle Isometric Reference Axes & Waterplane Shadow -->
    <g opacity="0.28" stroke="#334155" stroke-width="1" stroke-dasharray="6 6">
      <line x1="310" y1="710" x2="1580" y2="330" />
      <line x1="410" y1="320" x2="1480" y2="730" />
      <ellipse cx="965" cy="545" rx="550" ry="170" fill="none" stroke="#1e293b" stroke-width="1.5"/>
    </g>

    <!-- Main Isometric Vessel Group (Shifted slightly right so Top-Left Particulars Table has generous breathing room) -->
    <g transform="translate(55, 10)" filter="url(#softShadow)">
      <!-- Submerged Anti-Fouling Red Hull Bottom (Isometric 3D Volume) -->
      <path d="M 380,615 L 490,670 L 1350,435 L 1465,375 L 1435,345 L 1295,380 L 420,585 Z"
            fill="url(#hullBottomGrad)" stroke="#ef4444" stroke-width="1.8"/>

      <!-- Bulbous Bow (3D Isometric Forward Nose) -->
      <path d="M 1350,435 C 1450,415 1510,390 1515,365 C 1515,345 1475,342 1435,355 Z"
            fill="#991b1b" stroke="#f87171" stroke-width="2"/>

      <!-- Starboard & Port Isometric Hull Side Shell -->
      <path d="M 355,540 L 485,620 L 1370,385 L 1485,305 L 1390,265 L 445,485 Z"
            fill="url(#hullSideGrad)" stroke="#38bdf8" stroke-width="2.4"/>

      <!-- Upper Deck Isometric Plane -->
      <path d="M 355,540 L 445,485 L 1390,265 L 1485,305 L 1370,360 L 475,585 Z"
            fill="url(#deckGrad)" stroke="#94a3b8" stroke-width="2"/>

      <!-- Forecastle Deck (Forward Mooring & Bow Thruster Zone) -->
      <path d="M 1275,292 L 1390,265 L 1485,305 L 1365,345 L 1265,312 Z"
            fill="#334155" stroke="#38bdf8" stroke-width="1.8"/>
      <circle cx="1395" cy="392" r="16" fill="#0284c7" fill-opacity="0.38" stroke="#38bdf8" stroke-width="2"/>
      <line x1="1383" y1="392" x2="1407" y2="392" stroke="#e0f2fe" stroke-width="2"/>
      <line x1="1395" y1="380" x2="1395" y2="404" stroke="#e0f2fe" stroke-width="2"/>

      <!-- Isometric 3D Cutaway Membrane Cargo Tanks (No.4, No.3, No.2, No.1) -->
      <!-- Tank #4 (Aft Cargo Tank) -->
      <g>
        <polygon points="620,468 765,434 835,478 690,514" fill="#38bdf8" fill-opacity="0.3" stroke="#38bdf8" stroke-width="2"/>
        <polygon points="620,468 690,514 690,582 620,536" fill="url(#tankCryoGrad)" stroke="#38bdf8" stroke-width="1.8"/>
        <polygon points="690,514 835,478 835,546 690,582" fill="url(#tankCryoGrad)" stroke="#7dd3fc" stroke-width="1.8"/>
        <text x="705" y="502" fill="#e0f2fe" font-family="monospace" font-size="15" font-weight="bold">TK #4</text>
      </g>

      <!-- Tank #3 (Mid-Aft Cargo Tank) -->
      <g>
        <polygon points="795,426 940,392 1010,436 865,472" fill="#38bdf8" fill-opacity="0.3" stroke="#38bdf8" stroke-width="2"/>
        <polygon points="795,426 865,472 865,540 795,494" fill="url(#tankCryoGrad)" stroke="#38bdf8" stroke-width="1.8"/>
        <polygon points="865,472 1010,436 1010,504 865,540" fill="url(#tankCryoGrad)" stroke="#7dd3fc" stroke-width="1.8"/>
        <text x="880" y="460" fill="#e0f2fe" font-family="monospace" font-size="15" font-weight="bold">TK #3</text>
      </g>

      <!-- Tank #2 (Mid-Fwd Cargo Tank) -->
      <g>
        <polygon points="970,384 1115,350 1185,394 1040,430" fill="#38bdf8" fill-opacity="0.3" stroke="#38bdf8" stroke-width="2"/>
        <polygon points="970,384 1040,430 1040,498 970,452" fill="url(#tankCryoGrad)" stroke="#38bdf8" stroke-width="1.8"/>
        <polygon points="1040,430 1185,394 1185,462 1040,498" fill="url(#tankCryoGrad)" stroke="#7dd3fc" stroke-width="1.8"/>
        <text x="1055" y="418" fill="#e0f2fe" font-family="monospace" font-size="15" font-weight="bold">TK #2</text>
      </g>

      <!-- Tank #1 (Forward Prismatic Cargo Tank) -->
      <g>
        <polygon points="1145,342 1275,312 1335,352 1215,388" fill="#38bdf8" fill-opacity="0.3" stroke="#38bdf8" stroke-width="2"/>
        <polygon points="1145,342 1215,388 1215,452 1145,408" fill="url(#tankCryoGrad)" stroke="#38bdf8" stroke-width="1.8"/>
        <polygon points="1215,388 1335,352 1335,416 1215,452" fill="url(#tankCryoGrad)" stroke="#7dd3fc" stroke-width="1.8"/>
        <text x="1218" y="378" fill="#e0f2fe" font-family="monospace" font-size="15" font-weight="bold">TK #1</text>
      </g>

      <!-- LNG Cargo Manifold & Vapor Header Pipe Rack -->
      <line x1="650" y1="485" x2="1280" y2="332" stroke="#f472b6" stroke-width="4"/>
      <line x1="660" y1="494" x2="1290" y2="341" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="10 4"/>
      <rect x="935" y="395" width="46" height="26" rx="4" transform="rotate(-14 935 395)" fill="#ec4899" fill-opacity="0.45" stroke="#f472b6" stroke-width="2"/>

      <!-- FGSS & Reliquefaction Compressor Room -->
      <g>
        <polygon points="545,470 625,450 665,480 585,502" fill="#ec4899" fill-opacity="0.38" stroke="#f472b6" stroke-width="2"/>
        <polygon points="545,470 585,502 585,542 545,510" fill="#be185d" fill-opacity="0.45" stroke="#f472b6" stroke-width="1.5"/>
        <polygon points="585,502 665,480 665,520 585,542" fill="#9d174d" fill-opacity="0.45" stroke="#f472b6" stroke-width="1.5"/>
        <text x="568" y="492" fill="#fce7f3" font-family="monospace" font-size="11" font-weight="bold">FGSS/RELIQ</text>
      </g>

      <!-- Accommodation Superstructure & Navigation Bridge -->
      <g>
        <polygon points="435,442 535,416 585,454 485,482" fill="#475569" stroke="#e2e8f0" stroke-width="2"/>
        <polygon points="435,442 485,482 485,562 435,522" fill="#334155" stroke="#cbd5e1" stroke-width="1.8"/>
        <polygon points="485,482 585,454 585,534 485,562" fill="#1e293b" stroke="#cbd5e1" stroke-width="1.8"/>
        <polygon points="450,408 545,384 595,418 495,444" fill="#0f172a" stroke="#f59e0b" stroke-width="2"/>
        <line x1="518" y1="405" x2="518" y2="352" stroke="#f59e0b" stroke-width="3"/>
        <line x1="496" y1="366" x2="540" y2="366" stroke="#fbbf24" stroke-width="2.5"/>
        <circle cx="518" cy="348" r="5" fill="#fbbf24"/>
      </g>

      <!-- Twin Funnel / Exhaust Casing -->
      <g>
        <polygon points="392,455 435,442 455,462 412,475" fill="#334155" stroke="#94a3b8" stroke-width="1.8"/>
        <polygon points="392,455 412,475 412,530 392,510" fill="#1e293b" stroke="#94a3b8" stroke-width="1.5"/>
        <ellipse cx="422" cy="456" rx="14" ry="6" fill="#ef4444" stroke="#fca5a5" stroke-width="1.5"/>
      </g>

      <!-- Engine Room Cutaway -->
      <g>
        <polygon points="420,565 535,535 575,568 460,600" fill="url(#machineryGrad)" stroke="#10b981" stroke-width="2"/>
        <polygon points="420,565 460,600 460,645 420,612" fill="url(#machineryGrad)" stroke="#10b981" stroke-width="1.8"/>
        <polygon points="460,600 575,568 575,612 460,645" fill="url(#machineryGrad)" stroke="#34d399" stroke-width="1.8"/>
        <text x="456" y="592" fill="#d1fae5" font-family="monospace" font-size="12" font-weight="bold">ME-GI / X-DF</text>
      </g>

      <!-- Twin Skeg / High-Efficiency Propeller & Rudder Bulb -->
      <g>
        <line x1="355" y1="620" x2="435" y2="598" stroke="#10b981" stroke-width="4"/>
        <circle cx="348" cy="622" r="20" fill="#f59e0b" fill-opacity="0.25" stroke="#fbbf24" stroke-width="2.5"/>
        <circle cx="348" cy="622" r="5" fill="#fbbf24"/>
        <polygon points="318,605 335,645 312,648" fill="#0284c7" stroke="#38bdf8" stroke-width="1.8"/>
      </g>

      <!-- Air Lubrication System (ALS) -->
      <g stroke="#38bdf8" stroke-width="1.6" stroke-dasharray="4 4" opacity="0.88">
        <line x1="690" y1="605" x2="1240" y2="455"/>
        <line x1="710" y1="615" x2="1260" y2="465"/>
        <circle cx="1180" cy="472" r="6" fill="#38bdf8"/>
      </g>
    </g>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Generates a second sample ISO sheet for 16,000 TEU Methanol Dual-Fuel Container Vessel
 */
export function createSampleIsoContainerVesselSvg(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1800 1000" width="1800" height="1000">
    <defs>
      <linearGradient id="cntHull" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#0f2942"/>
        <stop offset="100%" stop-color="#091526"/>
      </linearGradient>
    </defs>
    <g transform="translate(55, 10)">
      <path d="M 350,610 L 480,670 L 1380,425 L 1490,360 L 1410,320 L 420,565 Z" fill="#7f1d1d" stroke="#ef4444" stroke-width="1.8"/>
      <path d="M 330,530 L 470,615 L 1390,375 L 1510,295 L 1405,255 L 430,475 Z" fill="url(#cntHull)" stroke="#38bdf8" stroke-width="2.2"/>
      <polygon points="1030,310 1120,288 1165,325 1075,350" fill="#475569" stroke="#e2e8f0" stroke-width="2"/>
      <polygon points="1030,310 1075,350 1075,455 1030,415" fill="#334155" stroke="#cbd5e1" stroke-width="1.8"/>
      <polygon points="1075,350 1165,325 1165,430 1075,455" fill="#1e293b" stroke="#f59e0b" stroke-width="1.8"/>
      <polygon points="985,435 1095,408 1135,442 1025,470" fill="#ec4899" fill-opacity="0.38" stroke="#f472b6" stroke-width="2"/>
      <text x="1012" y="446" fill="#fce7f3" font-family="monospace" font-size="13" font-weight="bold">MeOH FUEL TK</text>
      <polygon points="620,445 960,360 1015,400 675,488" fill="#8b5cf6" fill-opacity="0.28" stroke="#a78bfa" stroke-width="2"/>
      <polygon points="1180,305 1370,260 1425,295 1235,345" fill="#8b5cf6" fill-opacity="0.28" stroke="#a78bfa" stroke-width="2"/>
      <polygon points="445,455 525,432 565,465 485,490" fill="#10b981" fill-opacity="0.35" stroke="#34d399" stroke-width="2"/>
      <circle cx="342" cy="618" r="20" fill="#f59e0b" fill-opacity="0.25" stroke="#fbbf24" stroke-width="2.5"/>
    </g>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}
