import React, { useState, useEffect } from "react";

/**
 * WCAG 2.2 Standard Foreground Ink Constants
 */
export const WCAG_DARK_INK = "#0f172a";
export const WCAG_LIGHT_INK = "#f8fafc";

/**
 * 레거시 다크 모드 기준 저장 배경색 -> 라이트 모드 평면 파스텔 서페이스 안전 보정 맵
 * (기존 workspace_active.json 내 저장된 어두운 배경색이 라이트 모드에서 과도하게 어둡게 뜨는 현상 방어)
 */
export const LIGHT_MODE_BG_PALETTE_MAP: Record<string, string> = {
  "#020617": "#e2e8f0",
  "#090d16": "#f1f5f9",
  "#0f172a": "#e2e8f0",
  "#1e293b": "#e2e8f0",
  "#334155": "#cbd5e1",
  "#475569": "#e2e8f0",
  "#18181b": "#e4e4e7",
  "#27272a": "#e4e4e7",
  "#1e1b4b": "#e0e7ff",
  "#312e81": "#e0e7ff",
  "#1e3a8a": "#dbeafe",
  "#172554": "#dbeafe",
  "#0c4a6e": "#e0f2fe",
  "#082f49": "#e0f2fe",
  "#083344": "#cffafe",
  "#164e63": "#cffafe",
  "#064e3b": "#d1fae5",
  "#022c22": "#d1fae5",
  "#14532d": "#dcfce7",
  "#134e4a": "#ccfbf1",
  "#4c0519": "#ffe4e6",
  "#881337": "#ffe4e6",
  "#450a0a": "#fee2e2",
  "#7f1d1d": "#fee2e2",
  "#451a03": "#fef3c7",
  "#78350f": "#fef3c7",
  "#422006": "#fef9c3",
  "#431407": "#ffedd5",
  "#3b0764": "#f3e8ff",
  "#581c87": "#f3e8ff",
  "#2e1065": "#ede9fe",
  "#4c1d95": "#ede9fe",
  "#4a044e": "#fae8ff",
  "#500724": "#fce7f3",
};

/**
 * 레거시 다크 모드 기준 밝은 텍스트 색상 -> 라이트 모드 고대비 딥 잉크(≥ 4.5:1) 안전 보정 맵
 */
export const LIGHT_MODE_TEXT_PALETTE_MAP: Record<string, string> = {
  "#ffffff": "#0f172a",
  "#f8fafc": "#0f172a",
  "#f1f5f9": "#0f172a",
  "#e2e8f0": "#1e293b",
  "#cbd5e1": "#334155",
  "#94a3b8": "#475569",
  "#a7f3d0": "#065f46",
  "#6ee7b7": "#047857",
  "#34d399": "#047857",
  "#10b981": "#047857",
  "#4ade80": "#15803d",
  "#22c55e": "#15803d",
  "#2dd4bf": "#0f766e",
  "#14b8a6": "#0f766e",
  "#fde68a": "#92400e",
  "#fcd34d": "#b45309",
  "#fbbf24": "#b45309",
  "#f59e0b": "#b45309",
  "#fde047": "#a16207",
  "#facc15": "#a16207",
  "#eab308": "#a16207",
  "#fdba74": "#c2410c",
  "#fb923c": "#c2410c",
  "#f97316": "#c2410c",
  "#bae6fd": "#075985",
  "#7dd3fc": "#0369a1",
  "#38bdf8": "#0369a1",
  "#0ea5e9": "#0369a1",
  "#a5f3fc": "#155e75",
  "#67e8f9": "#0e7490",
  "#22d3ee": "#0e7490",
  "#06b6d4": "#0e7490",
  "#bfdbfe": "#1e40af",
  "#93c5fd": "#1d4ed8",
  "#60a5fa": "#1d4ed8",
  "#3b82f6": "#1d4ed8",
  "#c7d2fe": "#3730a3",
  "#a5b4fc": "#4338ca",
  "#818cf8": "#4338ca",
  "#6366f1": "#4338ca",
  "#ddd6fe": "#5b21b6",
  "#c4b5fd": "#6d28d9",
  "#a78bfa": "#6d28d9",
  "#8b5cf6": "#6d28d9",
  "#e9d5ff": "#6b21a8",
  "#d8b4fe": "#6b21a8",
  "#c084fc": "#6b21a8",
  "#a855f7": "#6b21a8",
  "#f5d0fe": "#86198f",
  "#f0abfc": "#a21caf",
  "#e879f9": "#a21caf",
  "#fecdd3": "#9f1239",
  "#fda4af": "#be123c",
  "#fb7185": "#be123c",
  "#f43f5e": "#be123c",
  "#fecaca": "#991b1b",
  "#fca5a5": "#b91c1c",
  "#f87171": "#b91c1c",
  "#ef4444": "#b91c1c",
};

/**
 * HEX 또는 rgb()/rgba() 색상 문자열을 RGB(0~255)로 파싱
 */
export function parseHexToRgb(colorStr: string): { r: number; g: number; b: number } | null {
  if (!colorStr) return null;
  const trimmed = colorStr.trim();

  if (trimmed.toLowerCase().startsWith("rgb")) {
    const m = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
    if (m) {
      return {
        r: Math.min(255, Math.max(0, Number(m[1]))),
        g: Math.min(255, Math.max(0, Number(m[2]))),
        b: Math.min(255, Math.max(0, Number(m[3]))),
      };
    }
    return null;
  }

  const clean = trimmed.replace(/^#/, "");
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return { r, g, b };
  }
  if (clean.length === 6 || clean.length === 8) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
    return { r, g, b };
  }
  return null;
}

/**
 * WCAG 2.1 / 2.2 상대 휘도(Relative Luminance, 0.0 ~ 1.0) 계산
 * sRGB 선형화 임계값: 표준 0.04045 적용
 */
export function getRelativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r / 255, g / 255, b / 255].map((c) =>
    c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * 표준 전경 잉크(#0f172a / #f8fafc)의 정밀 상대 휘도 상수
 */
export const DARK_INK_LUM = getRelativeLuminance(15, 23, 42);
export const LIGHT_INK_LUM = getRelativeLuminance(248, 250, 252);

/**
 * 두 상대 휘도(L1, L2) 사이의 WCAG 2.2 명도 대비율(Contrast Ratio, 1.0 ~ 21.0) 계산
 */
export function getContrastRatio(lum1: number, lum2: number): number {
  const lighter = Math.max(lum1, lum2);
  const darker = Math.min(lum1, lum2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * [핵심 역할] 외부 Excel/데이터에서 임포트된 사용자 지정 셀 배경색에 대해
 * WCAG 2.2 AA 기준 대비율(≥ 4.5:1)을 만족하는 전경 글자색(#0f172a 또는 #f8fafc) 계산
 */
export function getContrastFgForBg(
  bgColor: string | undefined,
  fallbackLightMode: boolean = isDocumentLightMode()
): "#0f172a" | "#f8fafc" {
  const defaultFg = fallbackLightMode ? WCAG_DARK_INK : WCAG_LIGHT_INK;
  if (!bgColor || bgColor === "transparent" || bgColor.startsWith("var(")) {
    return defaultFg;
  }

  const rgb = parseHexToRgb(bgColor);
  if (!rgb) return defaultFg;

  const bgLum = getRelativeLuminance(rgb.r, rgb.g, rgb.b);
  const contrastWithDark = getContrastRatio(bgLum, DARK_INK_LUM);
  const contrastWithLight = getContrastRatio(bgLum, LIGHT_INK_LUM);

  if (contrastWithDark >= 4.5 && contrastWithDark >= contrastWithLight) {
    return WCAG_DARK_INK;
  }
  if (contrastWithLight >= 4.5) {
    return WCAG_LIGHT_INK;
  }
  return contrastWithDark >= contrastWithLight ? WCAG_DARK_INK : WCAG_LIGHT_INK;
}

/**
 * 어두운 HEX 색상을 흰색(#ffffff)과 지정 비율로 소프트 블렌딩하여 라이트 모드 평면 안전 틴트 생성
 */
export function softTintHexForLightMode(hex: string, whiteRatio = 0.84): string {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return hex;
  const r = Math.round(rgb.r * (1 - whiteRatio) + 255 * whiteRatio);
  const g = Math.round(rgb.g * (1 - whiteRatio) + 255 * whiteRatio);
  const b = Math.round(rgb.b * (1 - whiteRatio) + 255 * whiteRatio);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

/**
 * 밝은 HEX 텍스트 색상을 어두운 톤으로 스케일링하여 흰색 배경 위 WCAG 4.5:1 이상 가독성 확보
 */
export function darkenHexForLightMode(hex: string, factor = 0.48): string {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return hex;
  const r = Math.round(rgb.r * factor);
  const g = Math.round(rgb.g * factor);
  const b = Math.round(rgb.b * factor);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${b.toString(16).padStart(2, "0")}`;
}

/**
 * 문서의 테마 상태를 Dual-Sync (`data-theme="light" | "dark"` + `.light-theme` 클래스)로 일괄 동기화
 */
export function syncDocumentTheme(theme: "light" | "dark"): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  const resolved: "light" | "dark" = theme === "light" ? "light" : "dark";
  if (root.getAttribute("data-theme") !== resolved) {
    root.setAttribute("data-theme", resolved);
  }
  if (resolved === "light") {
    if (!root.classList.contains("light-theme")) {
      root.classList.add("light-theme");
    }
  } else {
    if (root.classList.contains("light-theme")) {
      root.classList.remove("light-theme");
    }
  }
}

/**
 * 현재 문서가 라이트 모드(`data-theme="light"` 또는 `html.light-theme`)인지 확인
 * (Dual-Sync 및 `:root[data-theme="dark"]:not(.light-theme)` 선택자 우선순위와 100% 일치)
 */
export function isDocumentLightMode(): boolean {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  if (root.classList.contains("light-theme")) return true;
  return root.getAttribute("data-theme") === "light";
}

/**
 * `data-theme` 속성 및 `html.light-theme` 클래스 변경을 실시간 감지하는 React Hook
 */
export function useIsLightMode(): boolean {
  const [isLight, setIsLight] = useState<boolean>(() => isDocumentLightMode());

  useEffect(() => {
    if (typeof document === "undefined") return;
    const sync = () => {
      const next = isDocumentLightMode();
      setIsLight((prev) => (prev !== next ? next : prev));
    };
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme"],
    });
    window.addEventListener("app-theme-change", sync);
    return () => {
      observer.disconnect();
      window.removeEventListener("app-theme-change", sync);
    };
  }, []);

  return isLight;
}

/**
 * 사용자 지정 셀/열 배경색을 평면 단색으로 정제하되,
 * 라이트 모드에서 과도하게 어두운 레거시 배경(상대 휘도 < 0.35)만 안전 틴트 보정
 */
export function adaptBgColorForTheme(
  bgColor: string | undefined,
  isLightMode: boolean = isDocumentLightMode()
): string | undefined {
  if (!bgColor || bgColor === "transparent") return undefined;
  const trimmed = bgColor.trim();
  if (trimmed.startsWith("var(")) return trimmed;
  if (!isLightMode) return trimmed;

  const lower = trimmed.toLowerCase();
  if (LIGHT_MODE_BG_PALETTE_MAP[lower]) {
    return LIGHT_MODE_BG_PALETTE_MAP[lower];
  }

  const rgb = parseHexToRgb(lower);
  if (rgb) {
    const lum = getRelativeLuminance(rgb.r, rgb.g, rgb.b);
    if (lum < 0.35) {
      const hex = `#${rgb.r.toString(16).padStart(2, "0")}${rgb.g.toString(16).padStart(2, "0")}${rgb.b.toString(16).padStart(2, "0")}`;
      return softTintHexForLightMode(hex, 0.84);
    }
  }

  return trimmed;
}

/**
 * 스프레드시트 제목열(Column Header) 배경 스타일 (런타임 그라데이션 제거 -> 평면 단색 + WCAG 전경색 보장)
 */
export function adaptColumnHeaderBgForTheme(
  colBgColor: string | undefined,
  isLightMode: boolean = isDocumentLightMode()
): React.CSSProperties {
  if (!colBgColor || colBgColor === "transparent") return {};
  const resolvedBg = adaptBgColorForTheme(colBgColor, isLightMode) || colBgColor;
  return {
    backgroundColor: resolvedBg,
    color: getContrastFgForBg(resolvedBg, isLightMode),
  };
}

/**
 * 스프레드시트 본문 셀(Body Cell) 커스텀 배경 스타일 (런타임 그라데이션/임의 투명도 35·70 제거 -> 평면 단색 + WCAG 전경색 보장)
 */
export function adaptCellBgStyleForTheme(
  customCellBg: string | undefined,
  colBgColor: string | undefined,
  isLightMode: boolean = isDocumentLightMode()
): React.CSSProperties {
  const targetBg =
    customCellBg && customCellBg !== "transparent"
      ? customCellBg
      : colBgColor && colBgColor !== "transparent"
        ? colBgColor
        : undefined;

  if (!targetBg) return {};

  const resolvedBg = adaptBgColorForTheme(targetBg, isLightMode) || targetBg;
  return {
    backgroundColor: resolvedBg,
    color: getContrastFgForBg(resolvedBg, isLightMode),
  };
}

/**
 * 텍스트 색상을 현재 테마 및 배경 대비율(WCAG 2.2 ≥ 4.5:1)을 만족하도록 자동 보정
 */
export function adaptTextColorForTheme(
  textColor: string | undefined,
  isLightMode: boolean = isDocumentLightMode(),
  cellBgColor?: string
): string | undefined {
  if (cellBgColor && cellBgColor !== "transparent" && !textColor) {
    const resolvedBg = adaptBgColorForTheme(cellBgColor, isLightMode) || cellBgColor;
    return getContrastFgForBg(resolvedBg, isLightMode);
  }
  if (!textColor) return undefined;

  const trimmed = textColor.trim();
  if (trimmed.startsWith("var(")) return trimmed;

  if (!isLightMode) {
    if (cellBgColor && cellBgColor !== "transparent") {
      const bgRgb = parseHexToRgb(cellBgColor);
      const fgRgb = parseHexToRgb(trimmed);
      if (bgRgb && fgRgb) {
        const ratio = getContrastRatio(
          getRelativeLuminance(bgRgb.r, bgRgb.g, bgRgb.b),
          getRelativeLuminance(fgRgb.r, fgRgb.g, fgRgb.b)
        );
        if (ratio < 4.5) {
          return getContrastFgForBg(cellBgColor, false);
        }
      }
    }
    return trimmed;
  }

  // Light Mode: 1차 팔레트/휘도 기반 변환
  const lower = trimmed.toLowerCase();
  let candidateFg = LIGHT_MODE_TEXT_PALETTE_MAP[lower];

  if (!candidateFg) {
    const rgb = parseHexToRgb(lower);
    if (rgb) {
      const lum = getRelativeLuminance(rgb.r, rgb.g, rgb.b);
      const maxC = Math.max(rgb.r, rgb.g, rgb.b);
      const minC = Math.min(rgb.r, rgb.g, rgb.b);
      if (lum > 0.75 && maxC - minC < 30) {
        candidateFg = WCAG_DARK_INK;
      } else if (lum > 0.38) {
        candidateFg = darkenHexForLightMode(lower, 0.48);
      } else {
        candidateFg = trimmed;
      }
    } else {
      candidateFg = trimmed;
    }
  }

  // Light Mode: cellBgColor가 전달된 경우 보정된 배경색 대비 WCAG 2.2 대비율(≥ 4.5:1) 최종 검증
  if (cellBgColor && cellBgColor !== "transparent") {
    const resolvedBg = adaptBgColorForTheme(cellBgColor, true) || cellBgColor;
    const bgRgb = parseHexToRgb(resolvedBg);
    const fgRgb = parseHexToRgb(candidateFg);
    if (bgRgb && fgRgb) {
      const ratio = getContrastRatio(
        getRelativeLuminance(bgRgb.r, bgRgb.g, bgRgb.b),
        getRelativeLuminance(fgRgb.r, fgRgb.g, fgRgb.b)
      );
      if (ratio < 4.5) {
        return getContrastFgForBg(resolvedBg, true);
      }
    }
  }

  return candidateFg;
}

// ============================================================================
// 5. CSS 변수(OKLCH / RGB / HEX) → 표준 #rrggbb HEX 변환기 (Canvas 2D & PPTX 호환)
// ============================================================================

function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  const toHex = (n: number) => clampByte(n).toString(16).padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function parseOklchToHex(oklchStr: string): string | null {
  const match = oklchStr
    .trim()
    .match(/oklch\(\s*([0-9.]+%?)\s+([0-9.]+)\s+([0-9.]+)/i);
  if (!match) return null;

  const rawL = match[1];
  const L = rawL.endsWith("%")
    ? parseFloat(rawL) / 100
    : parseFloat(rawL);
  const C = parseFloat(match[2]);
  const H = parseFloat(match[3]);
  if (Number.isNaN(L) || Number.isNaN(C) || Number.isNaN(H)) return null;

  const hRad = (H * Math.PI) / 180;
  const a = C * Math.cos(hRad);
  const b = C * Math.sin(hRad);

  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;

  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;

  const rLin = +4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const gLin = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bLin = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;

  const toGammaByte = (x: number): number => {
    const clamped = Math.max(0, Math.min(1, x));
    const gamma =
      clamped <= 0.0031308
        ? 12.92 * clamped
        : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
    return Math.round(Math.max(0, Math.min(1, gamma)) * 255);
  };

  return rgbToHex(toGammaByte(rLin), toGammaByte(gLin), toGammaByte(bLin));
}

let sharedColorProbeCtx: CanvasRenderingContext2D | null = null;

/**
 * tokens.css의 CSS 변수(oklch, rgb, hex 등)를 getComputedStyle로 읽어
 * Canvas 2D 음영 연산·알파 블렌딩·PPTX 내보내기에서 안전하게 사용할 수 있는
 * 표준 6자리 `#rrggbb` HEX 문자열로 변환합니다.
 */
export function resolveCssVarToHex(
  cssVarName: string,
  fallbackHex = "#0f62fe"
): string {
  if (typeof document === "undefined") return fallbackHex;

  const normalizedVar = cssVarName.startsWith("--")
    ? cssVarName
    : `--${cssVarName}`;
  const rawVal = getComputedStyle(document.documentElement)
    .getPropertyValue(normalizedVar)
    .trim();

  if (!rawVal) return fallbackHex;

  // 1) 이미 HEX 형식인 경우
  const hexRgb = parseHexToRgb(rawVal);
  if (hexRgb) {
    return rgbToHex(hexRgb.r, hexRgb.g, hexRgb.b);
  }

  // 2) OKLCH 수학 변환
  if (rawVal.toLowerCase().startsWith("oklch(")) {
    const converted = parseOklchToHex(rawVal);
    if (converted) return converted;
  }

  // 3) rgb() / rgba() 파싱
  const rgbMatch = rawVal.match(
    /rgba?\(\s*(\d+)\s*[, ]\s*(\d+)\s*[, ]\s*(\d+)/i
  );
  if (rgbMatch) {
    return rgbToHex(
      Number(rgbMatch[1]),
      Number(rgbMatch[2]),
      Number(rgbMatch[3])
    );
  }

  // 4) Offscreen 1x1 Canvas 2D 폴백 (color-mix 등 복합 CSS 색상)
  try {
    if (!sharedColorProbeCtx) {
      const probeCanvas = document.createElement("canvas");
      probeCanvas.width = 1;
      probeCanvas.height = 1;
      sharedColorProbeCtx = probeCanvas.getContext("2d", {
        willReadFrequently: true,
      });
    }
    if (sharedColorProbeCtx) {
      sharedColorProbeCtx.clearRect(0, 0, 1, 1);
      sharedColorProbeCtx.fillStyle = fallbackHex;
      sharedColorProbeCtx.fillStyle = rawVal;
      sharedColorProbeCtx.fillRect(0, 0, 1, 1);
      const data = sharedColorProbeCtx.getImageData(0, 0, 1, 1).data;
      if (data[3] > 0) {
        return rgbToHex(data[0], data[1], data[2]);
      }
    }
  } catch {
    // ignore canvas probe error
  }

  return fallbackHex;
}

/**
 * 기준 #rrggbb HEX 색상의 명도를 조정합니다.
 * factor < 1: 어둡게 (우측면/하단부 음영), factor > 1: 밝게 (상단 캡 하이라이트)
 */
export function adjustHexBrightness(hex: string, factor: number): string {
  const rgb = parseHexToRgb(hex);
  if (!rgb) return hex;
  if (factor <= 1) {
    return rgbToHex(rgb.r * factor, rgb.g * factor, rgb.b * factor);
  }
  const lift = Math.min(1, factor - 1);
  return rgbToHex(
    rgb.r + (255 - rgb.r) * lift,
    rgb.g + (255 - rgb.g) * lift,
    rgb.b + (255 - rgb.b) * lift
  );
}

export interface Bar3DShadeSet {
  top: string;
  bot: string;
  side: string;
  cap: string;
}

/**
 * 단일 기준 HEX 색상으로부터 3D 직육면체 기둥의 4면(top, bot, side, cap) 표준 #rrggbb 음영 세트를 생성합니다.
 */
export function build3DBarShades(baseHex: string): Bar3DShadeSet {
  return {
    top: adjustHexBrightness(baseHex, 1.08),
    bot: adjustHexBrightness(baseHex, 0.78),
    side: adjustHexBrightness(baseHex, 0.62),
    cap: adjustHexBrightness(baseHex, 1.32),
  };
}

/**
 * tokens.css의 --chart-1 ~ --chart-6 시맨틱 차트 변수를 현재 테마 기준 #rrggbb 3D 음영 팔레트로 반환합니다.
 */
export function getResolvedChart3DPalette(): Bar3DShadeSet[] {
  const chartVars: Array<[string, string]> = [
    ["--chart-1", "#0f62fe"],
    ["--chart-2", "#0e9f6e"],
    ["--chart-3", "#8a3ffc"],
    ["--chart-4", "#d97706"],
    ["--chart-5", "#e11d48"],
    ["--chart-6", "#0072c3"],
  ];
  return chartVars.map(([cssVar, fallback]) =>
    build3DBarShades(resolveCssVarToHex(cssVar, fallback))
  );
}

