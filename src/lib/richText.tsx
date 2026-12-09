import { TextRun } from "../types";
import React from "react";
import { adaptTextColorForTheme } from "../utils/themeColorAdapter";

export interface CharStyle {
  bold?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  size?: number;
}

export function runsToCharStyles(text: string, runs: TextRun[] = []): CharStyle[] {
  const len = text.length;
  const arr: CharStyle[] = Array.from({ length: len }, () => ({}));
  
  for (const r of runs) {
    if (r.match) {
      let startIndex = 0;
      while (startIndex < len) {
        const idx = text.indexOf(r.match, startIndex);
        if (idx === -1) break;
        const e = idx + r.match.length;
        for (let i = idx; i < e; i++) {
          const st = arr[i];
          if (r.bold !== undefined) st.bold = r.bold;
          if (r.underline !== undefined) st.underline = r.underline;
          if (r.strike !== undefined) st.strike = r.strike;
          if (r.color !== undefined) st.color = r.color;
          if (r.size !== undefined) st.size = r.size;
        }
        startIndex = idx + 1;
      }
    } else if (r.start !== undefined && r.end !== undefined) {
      const s = Math.max(0, r.start);
      const e = Math.min(len, r.end);
      for (let i = s; i < e; i++) {
        const st = arr[i];
        if (r.bold !== undefined) st.bold = r.bold;
        if (r.underline !== undefined) st.underline = r.underline;
        if (r.strike !== undefined) st.strike = r.strike;
        if (r.color !== undefined) st.color = r.color;
        if (r.size !== undefined) st.size = r.size;
      }
    }
  }
  return arr;
}

function areStylesEqual(a: CharStyle, b: CharStyle): boolean {
  return (
    a.bold === b.bold &&
    a.underline === b.underline &&
    a.strike === b.strike &&
    a.color === b.color &&
    a.size === b.size
  );
}

// charStylesToRuns will now return match-based runs by grouping text
// But it's better to just APPEND to runs in toggleMark/setFormatValue
// so we don't need to reconvert to start/end runs, except to clean up.
// Actually, we can just return the raw runs with matches appended!

export function charStylesToRuns(styles: CharStyle[]): TextRun[] {
  // Legacy function - not strictly needed if we append, but let's keep signature for compatibility.
  // We'll just return it as start/end for legacy compatibility, wait, no!
  // We WANT to convert it to 'match' based!
  // But wait, if we return 'match' runs from here, we need the text.
  return [];
}

export function toggleMark(
  runs: TextRun[],
  text: string,
  start: number,
  end: number,
  mark: keyof Omit<CharStyle, "color" | "size">
): TextRun[] {
  if (start >= end) return runs;
  const styles = runsToCharStyles(text, runs);
  
  // Check if all characters in range have the mark
  let allHaveMark = true;
  for (let i = start; i < end; i++) {
    if (!styles[i][mark]) {
      allHaveMark = false;
      break;
    }
  }
  
  const newValue = !allHaveMark;
  const matchStr = text.substring(start, end);
  
  // We just append a new match-based run
  return [...runs, { match: matchStr, [mark]: newValue }];
}

export function setFormatValue(
  runs: TextRun[],
  text: string,
  start: number,
  end: number,
  format: "color" | "size",
  value: any
): TextRun[] {
  if (start >= end) return runs;
  const matchStr = text.substring(start, end);
  return [...runs, { match: matchStr, [format]: value }];
}

export function toSegments(text: string, runs: TextRun[]) {
  if (!text) return [];
  if (!runs || runs.length === 0) return [{ text, style: {} }];
  
  const styles = runsToCharStyles(text, runs);
  const segments: { text: string; style: CharStyle }[] = [];
  
  let currentStart = 0;
  let currentStyle = styles[0];
  for (let i = 1; i <= text.length; i++) {
    const style = i < text.length ? styles[i] : null;
    const isEqual = style ? areStylesEqual(currentStyle, style) : false;
    if (!isEqual) {
      segments.push({
        text: text.substring(currentStart, i),
        style: { ...currentStyle },
      });
      if (style) {
        currentStart = i;
        currentStyle = style;
      }
    }
  }
  return segments;
}

export function renderRich(text: string, runs?: TextRun[]) {
  if (!text) return null;
  const segments = toSegments(text, runs || []);
  const isLightMode =
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("light-theme");
  
  return segments.map((seg, i) => {
    if (Object.keys(seg.style).length === 0) {
      return <React.Fragment key={i}>{seg.text}</React.Fragment>;
    }
    const css: React.CSSProperties = {};
    if (seg.style.bold) css.fontWeight = "bold";
    if (seg.style.underline && seg.style.strike) {
      css.textDecoration = "underline line-through";
    } else if (seg.style.underline) {
      css.textDecoration = "underline";
    } else if (seg.style.strike) {
      css.textDecoration = "line-through";
    }
    if (seg.style.color) {
      css.color = adaptTextColorForTheme(seg.style.color, isLightMode) || seg.style.color;
    }
    if (seg.style.size) css.fontSize = `${seg.style.size}px`;
    
    return (
      <span key={i} style={css}>
        {seg.text}
      </span>
    );
  });
}

export function applyQuickFormat(
  runs: TextRun[] = [],
  text: string,
  start?: number,
  end?: number,
  format: { color: string; bold: boolean; underline?: boolean } = { color: '#f43f5e', bold: true, underline: false }
): TextRun[] {
  if (!text) return runs;
  const s = start !== undefined ? Math.max(0, start) : 0;
  const e = end !== undefined ? Math.min(text.length, end) : text.length;

  // 전체 텍스트에 적용하는 경우 (구간이 지정되지 않았거나 전체 길이에 해당하는 경우)
  if (s >= e || (s === 0 && e === text.length)) {
    return [{ match: text, color: format.color, bold: format.bold, underline: format.underline ?? false }];
  }

  // 부분 텍스트에 적용하는 경우
  const matchStr = text.substring(s, e);
  const newRun: TextRun = {
    match: matchStr,
    color: format.color,
    bold: format.bold,
    underline: format.underline ?? false,
  };
  return [...runs, newRun];
}
