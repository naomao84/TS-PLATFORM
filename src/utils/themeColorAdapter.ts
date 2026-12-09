import React, { useState, useEffect } from "react";

/**
 * 다크 모드 기준 팔레트 배경색 -> 라이트 모드 전용 고가독성 파스텔 서페이스 매핑
 * (배경 위 #0f172a / #1e293b 다크 텍스트와 WCAG AAA 7:1 이상 명도 대비 보장)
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
  "#1e1b4b": "#e0e7ff", // 인디고 (Indigo 100)
  "#312e81": "#e0e7ff", // 인디고 딥 (Indigo 100)
  "#1e3a8a": "#dbeafe", // 네이비/블루 (Blue 100)
  "#172554": "#dbeafe", // 블루 950 (Blue 100)
  "#0c4a6e": "#e0f2fe", // 스카이 딥 (Sky 100)
  "#082f49": "#e0f2fe", // 스카이 950 (Sky 100)
  "#083344": "#cffafe", // 다크시안 (Cyan 100)
  "#164e63": "#cffafe", // 시안 900 (Cyan 100)
  "#064e3b": "#d1fae5", // 에메랄드 (Emerald 100)
  "#022c22": "#d1fae5", // 에메랄드 950 (Emerald 100)
  "#14532d": "#dcfce7", // 그린 900 (Green 100)
  "#134e4a": "#ccfbf1", // 틸 900 (Teal 100)
  "#4c0519": "#ffe4e6", // 로즈 (Rose 100)
  "#881337": "#ffe4e6", // 로즈 900 (Rose 100)
  "#450a0a": "#fee2e2", // 레드 950 (Red 100)
  "#7f1d1d": "#fee2e2", // 레드 900 (Red 100)
  "#451a03": "#fef3c7", // 호박색/앰버 (Amber 100)
  "#78350f": "#fef3c7", // 앰버 900 (Amber 100)
  "#422006": "#fef9c3", // 옐로우 딥 (Yellow 100)
  "#431407": "#ffedd5", // 오렌지 950 (Orange 100)
  "#3b0764": "#f3e8ff", // 보라/퍼플 (Purple 100)
  "#581c87": "#f3e8ff", // 퍼플 900 (Purple 100)
  "#2e1065": "#ede9fe", // 바이올렛 950 (Violet 100)
  "#4c1d95": "#ede9fe", // 바이올렛 900 (Violet 100)
  "#4a044e": "#fae8ff", // 푸시아 950 (Fuchsia 100)
  "#500724": "#fce7f3", // 핑크 950 (Pink 100)
};

/**
 * 다크 모드 기준 밝은 텍스트 색상 -> 라이트 모드 전용 고대비 딥 잉크(700~800) 매핑
 */
export const LIGHT_MODE_TEXT_PALETTE_MAP: Record<string, string> = {
  "#ffffff": "#0f172a",
  "#f8fafc": "#0f172a",
  "#f1f5f9": "#0f172a",
  "#e2e8f0": "#1e293b",
  "#cbd5e1": "#334155",
  "#94a3b8": "#475569",
  // Emerald / Green / Teal
  "#a7f3d0": "#065f46",
  "#6ee7b7": "#047857",
  "#34d399": "#047857",
  "#10b981": "#047857",
  "#4ade80": "#15803d",
  "#22c55e": "#15803d",
  "#2dd4bf": "#0f766e",
  "#14b8a6": "#0f766e",
  // Amber / Yellow / Orange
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
  // Sky / Cyan / Blue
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
  // Indigo / Violet / Purple / Fuchsia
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
  // Rose / Red / Pink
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
 * HEX 색상 문자열을 RGB(0~255)로 파싱
 */
export function parseHexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const clean = hex.trim().replace(/^#/, "");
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
 * WCAG 2.1 상대 휘도(Relative Luminance, 0.0 ~ 1.0) 계산
 */
export function getRelativeLuminance(r: number, g: number, b: number): number {
  const [rs, gs, bs] = [r / 255, g / 255, b / 255].map((c) =>
    c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
  );
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * 어두운 HEX 색상을 흰색(#ffffff)과 지정 비율로 소프트 블렌딩하여 라이트 모드 파스텔 틴트 생성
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
 * 밝은 HEX 텍스트 색상을 어두운 톤으로 스케일링하여 흰색 배경 위 가독성 확보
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
 * 현재 문서가 라이트 모드(`html.light-theme`)인지 확인
 */
export function isDocumentLightMode(): boolean {
  return (
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("light-theme")
  );
}

/**
 * `html.light-theme` 클래스 변경을 실시간 감지하는 React Hook
 * (테마 토글 시 React.memo된 스프레드시트 행 및 모든 대시보드가 즉시 리렌더링되도록 보장)
 */
export function useIsLightMode(): boolean {
  const [isLight, setIsLight] = useState<boolean>(() => isDocumentLightMode());

  useEffect(() => {
    if (typeof document === "undefined") return;
    const sync = () => {
      const next = document.documentElement.classList.contains("light-theme");
      setIsLight((prev) => (prev !== next ? next : prev));
    };
    sync();

    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class"],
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
 * 배경색(셀, 행, 제목열, 상위 그룹, KPI 카드 등)을 현재 테마(라이트/다크)에 맞게 변환
 */
export function adaptBgColorForTheme(
  bgColor: string | undefined,
  isLightMode: boolean = isDocumentLightMode()
): string | undefined {
  if (!bgColor || bgColor === "transparent") return undefined;
  if (!isLightMode) return bgColor;

  const trimmed = bgColor.trim();
  if (trimmed.startsWith("var(")) return trimmed;

  const lower = trimmed.toLowerCase();
  if (LIGHT_MODE_BG_PALETTE_MAP[lower]) {
    return LIGHT_MODE_BG_PALETTE_MAP[lower];
  }

  // rgba(30, 58, 138, 0.28) 등 다크 모드용 반투명 네이비/다크 배경 보정
  if (lower.startsWith("rgba(")) {
    const m = lower.match(/rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)/);
    if (m) {
      const r = Number(m[1]);
      const g = Number(m[2]);
      const b = Number(m[3]);
      const a = Number(m[4]);
      const lum = getRelativeLuminance(r, g, b);
      if (lum < 0.25) {
        const clampedAlpha = Math.min(0.22, Math.max(0.1, a * 0.65));
        return `rgba(${r}, ${g}, ${b}, ${clampedAlpha.toFixed(2)})`;
      }
    }
    return trimmed;
  }

  // 임의의 어두운 HEX 색상(상대 휘도 < 0.35)이 들어온 경우 라이트 모드용 파스텔 틴트로 자동 변환
  if (lower.startsWith("#")) {
    const rgb = parseHexToRgb(lower);
    if (rgb) {
      const lum = getRelativeLuminance(rgb.r, rgb.g, rgb.b);
      if (lum < 0.35) {
        return softTintHexForLightMode(lower, 0.84);
      }
    }
  }

  return trimmed;
}

/**
 * 스프레드시트 제목열(Column Header) 배경 그라데이션을 테마에 맞게 생성
 */
export function adaptColumnHeaderBgForTheme(
  colBgColor: string | undefined,
  isLightMode: boolean = isDocumentLightMode()
): React.CSSProperties {
  if (!colBgColor || colBgColor === "transparent") return {};
  if (!isLightMode) {
    return {
      backgroundColor: "var(--color-brand-surface-highest)",
      backgroundImage: `linear-gradient(180deg, var(--color-brand-surface-highest) 0%, ${colBgColor} 100%)`,
    };
  }
  const adapted = adaptBgColorForTheme(colBgColor, true) || colBgColor;
  const opaqueBg = adapted.startsWith("rgba(") ? "#ffffff" : adapted;
  return {
    backgroundColor: opaqueBg,
    backgroundImage: `linear-gradient(180deg, #ffffff 0%, ${adapted} 100%)`,
  };
}

/**
 * 스프레드시트 본문 셀(Body Cell)의 커스텀 배경색 또는 열 배경색을 테마에 맞게 변환
 */
export function adaptCellBgStyleForTheme(
  customCellBg: string | undefined,
  colBgColor: string | undefined,
  isLightMode: boolean = isDocumentLightMode()
): React.CSSProperties {
  if (customCellBg && customCellBg !== "transparent") {
    if (!isLightMode) {
      return {
        backgroundColor: `${customCellBg}35`,
        boxShadow: `inset 0 0 0 1px ${customCellBg}70`,
      };
    }
    const adapted = adaptBgColorForTheme(customCellBg, true) || customCellBg;
    const borderTint = customCellBg.startsWith("#")
      ? softTintHexForLightMode(customCellBg, 0.55)
      : adapted;
    return {
      backgroundColor: adapted,
      boxShadow: `inset 0 0 0 1px ${borderTint}`,
    };
  }

  if (colBgColor && colBgColor !== "transparent") {
    if (!isLightMode) {
      return {
        backgroundImage: `linear-gradient(to bottom right, ${colBgColor}40, transparent)`,
      };
    }
    const adapted = adaptBgColorForTheme(colBgColor, true) || colBgColor;
    return {
      backgroundImage: `linear-gradient(to bottom right, ${adapted}95, rgba(255, 255, 255, 0.4))`,
    };
  }

  return {};
}

/**
 * 텍스트 색상을 현재 테마(라이트/다크) 및 배경색에 맞게 고대비로 자동 보정
 */
export function adaptTextColorForTheme(
  textColor: string | undefined,
  isLightMode: boolean = isDocumentLightMode()
): string | undefined {
  if (!textColor) return undefined;
  if (!isLightMode) return textColor;

  const trimmed = textColor.trim();
  if (trimmed.startsWith("var(")) return trimmed;

  const lower = trimmed.toLowerCase();
  if (LIGHT_MODE_TEXT_PALETTE_MAP[lower]) {
    return LIGHT_MODE_TEXT_PALETTE_MAP[lower];
  }

  if (lower.startsWith("#")) {
    const rgb = parseHexToRgb(lower);
    if (rgb) {
      const lum = getRelativeLuminance(rgb.r, rgb.g, rgb.b);
      // 매우 밝은 무채색(흰색~연회색)은 짙은 슬레이트(#0f172a)로 변환
      const maxC = Math.max(rgb.r, rgb.g, rgb.b);
      const minC = Math.min(rgb.r, rgb.g, rgb.b);
      if (lum > 0.75 && maxC - minC < 30) {
        return "#0f172a";
      }
      // 밝은 유채색(휘도 > 0.38)은 색상을 유지하면서 명도를 낮춰 흰색/파스텔 배경 위 4.5:1 이상 대비 확보
      if (lum > 0.38) {
        return darkenHexForLightMode(lower, 0.48);
      }
    }
  }

  return trimmed;
}
