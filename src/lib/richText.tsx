/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from "react";
import { TextRun, SemanticHighlightTone } from "../types";

export interface CharStyle {
  bold?: boolean;
  underline?: boolean;
  strike?: boolean;
  /** 레거시 전경 글자색이 매핑된 시맨틱 전경 톤 (--status-*-fg) */
  fgTone?: SemanticHighlightTone;
  /** 소프트 하이라이트 배경(highlight / bg / hl:*)이 매핑된 시맨틱 하이라이트 톤 (--status-*-soft-bg + --status-*-fg) */
  highlight?: SemanticHighlightTone;
  color?: string;
  bg?: string;
  size?: number;
}

export interface SemanticHighlightSpec {
  tone: SemanticHighlightTone;
  label: string;
  shortcut?: string;
  tokenCode: string;
  bgVar: string;
  fgVar: string;
  borderVar: string;
}

/**
 * 5가지 사전 정의 시맨틱 소프트 하이라이트 (Neutral / Info / Success / Warning / Danger Soft)
 */
export const SEMANTIC_HIGHLIGHT_WHITELIST: Record<
  SemanticHighlightTone,
  SemanticHighlightSpec
> = {
  neutral: {
    tone: "neutral",
    label: "중립 (Neutral)",
    tokenCode: "hl:neutral",
    bgVar: "var(--sys-surface-subtle)",
    fgVar: "var(--sys-fg-primary)",
    borderVar: "var(--sys-border-strong)",
  },
  info: {
    tone: "info",
    label: "정보/강조 (Info)",
    shortcut: "Alt+2",
    tokenCode: "hl:info",
    bgVar: "var(--status-info-soft-bg)",
    fgVar: "var(--status-info-fg)",
    borderVar: "var(--status-info-border)",
  },
  success: {
    tone: "success",
    label: "완료/적합 (Success)",
    shortcut: "Alt+3",
    tokenCode: "hl:success",
    bgVar: "var(--status-success-soft-bg)",
    fgVar: "var(--status-success-fg)",
    borderVar: "var(--status-success-border)",
  },
  warning: {
    tone: "warning",
    label: "검토/주의 (Warning)",
    tokenCode: "hl:warning",
    bgVar: "var(--status-warning-soft-bg)",
    fgVar: "var(--status-warning-fg)",
    borderVar: "var(--status-warning-border)",
  },
  danger: {
    tone: "danger",
    label: "위험/중요 (Danger)",
    shortcut: "Alt+1",
    tokenCode: "hl:danger",
    bgVar: "var(--status-danger-soft-bg)",
    fgVar: "var(--status-danger-fg)",
    borderVar: "var(--status-danger-border)",
  },
};

/**
 * 색상 문자열(HEX / 키워드 / hl:토큰)을 5가지 시맨틱 톤으로 정규화
 */
export function resolveSemanticHighlightTone(
  rawColorOrBg?: string,
  explicitTone?: SemanticHighlightTone
): SemanticHighlightTone | undefined {
  if (explicitTone && SEMANTIC_HIGHLIGHT_WHITELIST[explicitTone]) {
    return explicitTone;
  }
  if (!rawColorOrBg) return undefined;

  const normalized = rawColorOrBg.trim().toLowerCase();
  if (normalized === "hl:neutral" || normalized === "neutral") return "neutral";
  if (
    normalized === "hl:info" ||
    normalized === "info" ||
    normalized === "accent"
  )
    return "info";
  if (normalized === "hl:success" || normalized === "success") return "success";
  if (normalized === "hl:warning" || normalized === "warning") return "warning";
  if (normalized === "hl:danger" || normalized === "danger") return "danger";

  if (
    normalized.includes("f43f5e") ||
    normalized.includes("ef4444") ||
    normalized.includes("dc2626") ||
    normalized.includes("e11d48") ||
    normalized.includes("fecdd3") ||
    normalized.includes("rose") ||
    normalized.includes("red")
  ) {
    return "danger";
  }
  if (
    normalized.includes("3b82f6") ||
    normalized.includes("0ea5e9") ||
    normalized.includes("2563eb") ||
    normalized.includes("1d4ed8") ||
    normalized.includes("6366f1") ||
    normalized.includes("8b5cf6") ||
    normalized.includes("baee") ||
    normalized.includes("bae6fd") ||
    normalized.includes("blue") ||
    normalized.includes("sky") ||
    normalized.includes("indigo")
  ) {
    return "info";
  }
  if (
    normalized.includes("10b981") ||
    normalized.includes("22c55e") ||
    normalized.includes("059669") ||
    normalized.includes("047857") ||
    normalized.includes("14b8a6") ||
    normalized.includes("bbf7d0") ||
    normalized.includes("emerald") ||
    normalized.includes("green")
  ) {
    return "success";
  }
  if (
    normalized.includes("f59e0b") ||
    normalized.includes("eab308") ||
    normalized.includes("f97316") ||
    normalized.includes("d97706") ||
    normalized.includes("fef08a") ||
    normalized.includes("amber") ||
    normalized.includes("yellow") ||
    normalized.includes("orange")
  ) {
    return "warning";
  }
  return "neutral";
}

/**
 * URL 또는 링크 패턴인지 판별 (링크 전용 밑줄 허용 검사용)
 */
export function isLinkTextSegment(segment: string): boolean {
  const trimmed = segment.trim();
  if (!trimmed) return false;
  return (
    /^(https?:\/\/|mailto:|www\.|file:\/\/)/i.test(trimmed) ||
    /\b(https?:\/\/[^\s]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})\b/i.test(
      trimmed
    )
  );
}

/**
 * TextRun[] -> 문자 단위 CharStyle[] 변환:
 * - 소프트 하이라이트(`run.highlight`, `run.bg`, 또는 `hl:*` 토큰 코드)는 `chars[idx].highlight`(--status-*-soft-bg 계열)로 매핑
 * - 과거 workspace_active.json의 레거시 순수 글자색(`run.color` HEX)은 `chars[idx].fgTone`(--status-*-fg 계열 전경색)으로 분리 매핑하여
 *   라이트/다크 테마 전환 시에도 전경/배경 대비가 절대 깨지지 않도록 보장
 */
export function runsToChars(text: string, runs?: TextRun[]): CharStyle[] {
  const chars: CharStyle[] = Array.from({ length: text.length }, () => ({}));
  if (!runs) return chars;

  runs.forEach((run) => {
    const isExplicitHighlightToken =
      Boolean(run.highlight) ||
      Boolean(run.bg) ||
      Boolean(run.color && run.color.trim().toLowerCase().startsWith("hl:"));

    const resolvedBgTone = isExplicitHighlightToken
      ? resolveSemanticHighlightTone(run.bg || run.color, run.highlight)
      : undefined;

    const resolvedFgTone =
      !isExplicitHighlightToken && run.color
        ? resolveSemanticHighlightTone(run.color)
        : undefined;

    const applyStyle = (idx: number) => {
      if (idx >= 0 && idx < text.length) {
        if (run.bold !== undefined) chars[idx].bold = run.bold;
        if (run.underline !== undefined) chars[idx].underline = run.underline;
        if (run.strike !== undefined) chars[idx].strike = run.strike;

        if (resolvedBgTone !== undefined) {
          chars[idx].highlight = resolvedBgTone;
          chars[idx].color =
            SEMANTIC_HIGHLIGHT_WHITELIST[resolvedBgTone].tokenCode;
        }
        if (resolvedFgTone !== undefined) {
          chars[idx].fgTone = resolvedFgTone;
        }
      }
    };

    if (run.start !== undefined && run.end !== undefined) {
      for (let i = run.start; i < run.end; i++) applyStyle(i);
    } else if (run.match) {
      let pos = 0;
      while (pos < text.length) {
        const idx = text.indexOf(run.match, pos);
        if (idx === -1) break;
        for (let i = idx; i < idx + run.match.length; i++) applyStyle(i);
        pos = idx + run.match.length;
      }
    }
  });

  return chars;
}

export function charsToRuns(chars: CharStyle[]): TextRun[] {
  const runs: TextRun[] = [];
  if (chars.length === 0) return runs;

  const isSameStyle = (a: CharStyle, b: CharStyle) =>
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.underline) === Boolean(b.underline) &&
    a.highlight === b.highlight &&
    a.fgTone === b.fgTone;

  const hasStyle = (s: CharStyle) =>
    Boolean(s.bold || s.underline || s.highlight || s.fgTone || s.color);

  let start = 0;
  for (let i = 1; i <= chars.length; i++) {
    if (i === chars.length || !isSameStyle(chars[start], chars[i])) {
      if (hasStyle(chars[start])) {
        const bgTone = chars[start].highlight;
        const fgTone = chars[start].fgTone;
        runs.push({
          start,
          end: i,
          ...(chars[start].bold ? { bold: true } : {}),
          ...(chars[start].underline ? { underline: true } : {}),
          ...(bgTone
            ? {
                highlight: bgTone,
                color: SEMANTIC_HIGHLIGHT_WHITELIST[bgTone].tokenCode,
              }
            : fgTone
            ? {
                color: fgTone,
              }
            : {}),
        });
      }
      start = i;
    }
  }
  return runs;
}

export function renderRich(
  text: string,
  runs?: TextRun[],
  highlight?: string
): React.ReactNode {
  if (!text) return text;
  if ((!runs || runs.length === 0) && !highlight) return text;

  const chars = runsToChars(text, runs);

  const isSame = (a: CharStyle, b: CharStyle) =>
    Boolean(a.bold) === Boolean(b.bold) &&
    Boolean(a.underline) === Boolean(b.underline) &&
    a.highlight === b.highlight &&
    a.fgTone === b.fgTone;

  const segments: { text: string; style: CharStyle }[] = [];
  let start = 0;
  for (let i = 1; i <= text.length; i++) {
    if (i === text.length || !isSame(chars[start], chars[i])) {
      segments.push({ text: text.slice(start, i), style: chars[start] });
      start = i;
    }
  }

  return segments.map((seg, i) => {
    const s: React.CSSProperties = {};
    if (seg.style.bold) {
      s.fontWeight = 700;
    }

    const bgTone = seg.style.highlight;
    const fgTone = seg.style.fgTone;

    if (bgTone && SEMANTIC_HIGHLIGHT_WHITELIST[bgTone]) {
      // 시맨틱 소프트 하이라이트 배경(--status-*-soft-bg) + 시맨틱 전경색(--status-*-fg) 쌍으로 대비 보장
      const spec = SEMANTIC_HIGHLIGHT_WHITELIST[bgTone];
      s.backgroundColor = spec.bgVar;
      s.color =
        fgTone && SEMANTIC_HIGHLIGHT_WHITELIST[fgTone]
          ? SEMANTIC_HIGHLIGHT_WHITELIST[fgTone].fgVar
          : spec.fgVar;
      s.border = `1px solid ${spec.borderVar}`;
      s.borderRadius = "3px";
      s.padding = "0 4px";
      s.fontWeight = seg.style.bold ? 700 : 600;
    } else if (fgTone && SEMANTIC_HIGHLIGHT_WHITELIST[fgTone]) {
      // 레거시 글자색(color)만 있는 경우 시맨틱 전경색(--status-*-fg 계열)으로 분리 매핑
      const spec = SEMANTIC_HIGHLIGHT_WHITELIST[fgTone];
      s.color = spec.fgVar;
    }

    // 밑줄은 링크(URL)이거나 명시적 링크 밑줄이 지정된 경우에만 허용
    const allowLinkUnderline =
      Boolean(seg.style.underline) || isLinkTextSegment(seg.text);
    if (allowLinkUnderline) {
      s.textDecoration = "underline";
      s.textUnderlineOffset = "2px";
      if (!bgTone && !fgTone) {
        s.color = "var(--sys-accent)";
      }
    }

    let content: React.ReactNode = seg.text;
    if (highlight && highlight.trim() !== "") {
      const escaped = highlight.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const parts = seg.text.split(new RegExp(`(${escaped})`, "gi"));
      content = parts.map((part, j) =>
        part.toLowerCase() === highlight.toLowerCase() ? (
          <mark
            key={j}
            style={{
              backgroundColor: "var(--status-warning-soft-bg)",
              color: "var(--status-warning-fg)",
            }}
            className="rounded-xs px-0.5 font-semibold"
          >
            {part}
          </mark>
        ) : (
          part
        )
      );
    }

    return (
      <span key={i} style={s}>
        {content}
      </span>
    );
  });
}

export function toggleMark(
  runs: TextRun[] | undefined,
  text: string,
  start: number,
  end: number,
  mark: "bold" | "underline" | "strike"
): TextRun[] {
  if (start === end) return runs || [];
  if (mark === "strike") return runs || [];
  const chars = runsToChars(text, runs);
  let allHave = true;
  for (let i = start; i < end; i++) {
    if (!chars[i][mark]) {
      allHave = false;
      break;
    }
  }
  for (let i = start; i < end; i++) {
    chars[i][mark] = !allHave;
  }
  return charsToRuns(chars);
}

export function setFormatValue(
  runs: TextRun[] | undefined,
  text: string,
  start: number,
  end: number,
  key: "color" | "size" | "highlight" | "bg",
  value: any
): TextRun[] {
  if (start === end) return runs || [];
  if (key === "size") return runs || [];

  const chars = runsToChars(text, runs);
  const resolvedTone =
    value === undefined || value === null || value === ""
      ? undefined
      : resolveSemanticHighlightTone(
          String(value),
          value as SemanticHighlightTone
        );

  for (let i = start; i < end; i++) {
    if (!resolvedTone) {
      delete chars[i].highlight;
      delete chars[i].fgTone;
      delete chars[i].color;
    } else {
      chars[i].highlight = resolvedTone;
      delete chars[i].fgTone;
      chars[i].color = SEMANTIC_HIGHLIGHT_WHITELIST[resolvedTone].tokenCode;
    }
  }
  return charsToRuns(chars);
}

export function applyQuickFormat(
  runs: TextRun[] | undefined,
  text: string,
  start: number | undefined,
  end: number | undefined,
  style: {
    color?: string;
    highlight?: SemanticHighlightTone;
    bold?: boolean;
    underline?: boolean;
  }
): TextRun[] {
  if (!text) return runs || [];
  const s =
    start !== undefined && end !== undefined && start < end ? start : 0;
  const e =
    start !== undefined && end !== undefined && start < end ? end : text.length;
  if (s === e) return runs || [];

  const targetTone =
    resolveSemanticHighlightTone(style.color, style.highlight) || "info";
  const chars = runsToChars(text, runs);
  let allMatch = true;
  for (let i = s; i < e; i++) {
    const c = chars[i];
    const matchTone = c.highlight === targetTone || c.fgTone === targetTone;
    const matchBold =
      style.bold !== undefined ? Boolean(c.bold) === style.bold : true;
    if (!matchTone || !matchBold) {
      allMatch = false;
      break;
    }
  }

  for (let i = s; i < e; i++) {
    if (allMatch) {
      delete chars[i].highlight;
      delete chars[i].fgTone;
      delete chars[i].color;
      if (style.bold !== undefined) delete chars[i].bold;
      delete chars[i].underline;
    } else {
      chars[i].highlight = targetTone;
      delete chars[i].fgTone;
      chars[i].color = SEMANTIC_HIGHLIGHT_WHITELIST[targetTone].tokenCode;
      if (style.bold !== undefined) chars[i].bold = style.bold;
      if (isLinkTextSegment(text.slice(s, e))) {
        chars[i].underline = true;
      } else {
        delete chars[i].underline;
      }
    }
  }

  return charsToRuns(chars);
}
