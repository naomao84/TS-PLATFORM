import * as pdfjsLib from 'pdfjs-dist';
// @ts-expect-error - Vite specific import for worker
import PdfWorker from './pdf.worker?worker&inline';

let workerPort: any = null;

function ensureWorker() {
  if (!workerPort) {
    workerPort = new PdfWorker();
    pdfjsLib.GlobalWorkerOptions.workerPort = workerPort;
  }
}

export async function getPdfInfo(arrayBuffer: ArrayBuffer): Promise<{ numPages: number }> {
  ensureWorker();
  const data = new Uint8Array(arrayBuffer.slice(0));
  try {
    const loadingTask = pdfjsLib.getDocument({ data });
    const pdf = await loadingTask.promise;
    return { numPages: pdf.numPages };
  } catch (err: any) {
    if (err.name === 'PasswordException') {
      throw new Error('DRM_LOCKED');
    }
    throw err;
  }
}

export async function extractTextFromPageRange(arrayBuffer: ArrayBuffer, startPage: number, endPage: number): Promise<string> {
  const pages = await extractAndCleanPages(arrayBuffer, startPage, endPage);
  return pages.join('\n');
}

export async function extractAndCleanPages(arrayBuffer: ArrayBuffer, startPage: number, endPage: number): Promise<string[]> {
  ensureWorker();
  const data = new Uint8Array(arrayBuffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;
  
  const actualStart = Math.max(1, startPage);
  const actualEnd = Math.min(pdf.numPages, endPage);
  
  // 1. Extract raw lines from all requested pages
  const rawPages: { lines: string[] }[] = [];
  
  for (let i = actualStart; i <= actualEnd; i++) {
    const page = await pdf.getPage(i);
    const textContent = await page.getTextContent();
    
    let pageText = '';
    let lastY = null;
    
    for (const item of textContent.items as any[]) {
      const str = item.str || '';
      const trimmed = str.trim();
      const isBulletOrHeading = /^([-•*○◎◆◇□■△▲▽▼·∙▪▫–—―]|(?:[①-⑳])|(?:\d+(?:\.\d+)*[.)\]]?\s+)|(?:제\s*\d+\s*[장절조항]\s+))/.test(trimmed);

      if (lastY !== null && (Math.abs(item.transform[5] - lastY) > 4 || (isBulletOrHeading && pageText.length > 0 && !pageText.endsWith('\n')))) {
        pageText += '\n';
      } else if (lastY !== null && pageText.length > 0 && !pageText.endsWith(' ') && !pageText.endsWith('\n')) {
        pageText += ' ';
      }
      pageText += str;
      lastY = item.transform[5];
    }
    rawPages.push({ lines: pageText.split('\n') });
  }

  // 2. Advanced Header/Footer filtering across pages
  // We try to identify strings that occur at the top/bottom of multiple pages
  const headerCandidates = new Map<string, number>();
  const footerCandidates = new Map<string, number>();

  rawPages.forEach(page => {
    // Check top 3 lines
    for (let j = 0; j < Math.min(4, page.lines.length); j++) {
      const t = page.lines[j].trim();
      if (t.length > 0) {
        headerCandidates.set(t, (headerCandidates.get(t) || 0) + 1);
      }
    }
    // Check bottom 3 lines
    for (let j = page.lines.length - 1; j >= Math.max(0, page.lines.length - 4); j--) {
      const t = page.lines[j].trim();
      if (t.length > 0) {
        footerCandidates.set(t, (footerCandidates.get(t) || 0) + 1);
      }
    }
  });

  // A line is considered a repetitive header/footer if it appears on more than 30% of the extracted pages (min 2 pages if applicable)
  const threshold = Math.max(2, Math.floor(rawPages.length * 0.3));

  const resultPages: string[] = [];

  rawPages.forEach((page) => {
    const lines = page.lines;
    let startIndex = 0;
    let endIndex = lines.length - 1;

    // Filter top lines
    for (let j = 0; j < Math.min(4, lines.length); j++) {
      const t = lines[j].trim();
      if (/^(?:-\s*\d+\s*-|\[\s*\d+\s*\]|\d+|page\s*\d+|Page\s*\d+|[<>]?\d+[<>]?|\d+\s*\/\s*\d+)$/i.test(t) || (headerCandidates.get(t) || 0) >= threshold) {
        startIndex = j + 1;
      } else {
        // If we hit a line that isn't a header, stop looking for headers
        break;
      }
    }

    // Filter bottom lines
    for (let j = lines.length - 1; j >= Math.max(0, lines.length - 4); j--) {
      const t = lines[j].trim();
      if (/^(?:-\s*\d+\s*-|\[\s*\d+\s*\]|\d+|page\s*\d+|Page\s*\d+|[<>]?\d+[<>]?|\d+\s*\/\s*\d+)$/i.test(t) || (footerCandidates.get(t) || 0) >= threshold) {
        endIndex = j - 1;
      } else {
        // If we hit a line that isn't a footer, stop looking for footers
        break;
      }
    }

    if (startIndex <= endIndex) {
      const filteredLines = lines.slice(startIndex, endIndex + 1);
      resultPages.push(filteredLines.join('\n') + '\n');
    } else {
      resultPages.push(''); // Empty page after filtering
    }
  });

  return resultPages;
}

export async function extractTextFromPDF(arrayBuffer: ArrayBuffer): Promise<string> {
  ensureWorker();
  const data = new Uint8Array(arrayBuffer.slice(0));
  const loadingTask = pdfjsLib.getDocument({ data });
  const pdf = await loadingTask.promise;
  return extractTextFromPageRange(arrayBuffer, 1, pdf.numPages);
}

export interface ParsedSentence {
  text: string;
  indent: number;
  hierarchy?: string;
  depth?: number;
  category?: string;
}

function preprocessDocumentLines(rawText: string): string[] {
  const initialLines = rawText.split(/\r?\n/);
  const refinedLines: string[] = [];

  // Match e.g. "6.     Fuel Transfer Rate and Pressure control - The vessel's..."
  const inlineHeadingBulletRegex = /^(\s*(?:제\s*\d+\s*[장절조항]|\d+(?:\.\d+)*[.)\]]?|\([0-9a-zA-Z가-힣]+\)|[A-Za-z가-힣][.)]|[IVXivx]+[.)])\s+[^\n\r-]+?)\s+([-•*–—―]\s+.+)$/;
  // Match e.g. "- First sub-paragraph. - Second sub-paragraph."
  const inlineBulletSplitRegex = /(?<=[.!?;\w\)]|\b)\s+([-•*–—―]\s+[A-Za-z가-힣0-9\(\"\'\[])/;

  for (const raw of initialLines) {
    let line = raw;
    const hbMatch = line.match(inlineHeadingBulletRegex);
    if (hbMatch) {
      refinedLines.push(hbMatch[1].trim());
      line = hbMatch[2].trim();
    }

    const trimmed = line.trim();
    if (trimmed.startsWith('-') || trimmed.startsWith('•') || trimmed.startsWith('*') || trimmed.startsWith('–') || trimmed.startsWith('—') || trimmed.startsWith('―')) {
      const parts = line.split(inlineBulletSplitRegex);
      if (parts.length > 1) {
        let curr = parts[0];
        let k = 1;
        while (k < parts.length) {
          if (curr.trim()) refinedLines.push(curr.trim());
          curr = parts[k] + (parts[k+1] || "");
          k += 2;
        }
        if (curr.trim()) refinedLines.push(curr.trim());
        continue;
      }
    }
    refinedLines.push(line);
  }
  return refinedLines;
}

const LIST_MARKER_REGEX = /^(\s*)([-•*○◎◆◇□■△▲▽▼·∙▪▫–—―①-⑳]|(?:제\s*\d+\s*[장절조항])|(?:\d+(?:\.\d+)*[.)\]]?)|(?:[a-zA-Z가-힣]{1,2}|[IVXivx]+)[.)\]]|(?:\([0-9a-zA-Z가-힣]+\)))(?=\s|$)/;
const BULLET_START_REGEX = /^(\s*)([-•*○◎◆◇□■△▲▽▼·∙▪▫–—―]|(?:[①-⑳]))(?:\s+|$)/;

export function splitIntoSentencesWithHierarchy(text: string): ParsedSentence[] {
  const result: ParsedSentence[] = [];
  const lines = preprocessDocumentLines(text);
  
  const mergedLines: { text: string, wsIndent: number, marker: string }[] = [];
  let currentParagraph = "";
  let currentIndent = 0;
  let currentMarker = "";

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const line = rawLine.trim();
    if (!line) {
      if (currentParagraph) {
        mergedLines.push({ text: currentParagraph, wsIndent: currentIndent, marker: currentMarker });
        currentParagraph = "";
      }
      continue;
    }
    
    const markerMatch = rawLine.match(LIST_MARKER_REGEX);
    const marker = markerMatch ? markerMatch[2] : "";
    const leadingWs = markerMatch ? markerMatch[1] : (rawLine.match(/^[\s\t]+/) || [''])[0];
    
    let wsIndent = 0;
    for (const char of leadingWs) {
      if (char === '\t') wsIndent += 4;
      else wsIndent += 1;
    }
    
    const isBullet = BULLET_START_REGEX.test(rawLine);
    const prevIsBullet = BULLET_START_REGEX.test(currentParagraph);
    const prevEndsWithSentence = /[.!?؛;:]$/.test(currentParagraph.trim());

    if (marker || wsIndent > 0 || isBullet) {
      if (currentParagraph) {
        mergedLines.push({ text: currentParagraph, wsIndent: currentIndent, marker: currentMarker });
        currentParagraph = "";
      }
      currentParagraph = line;
      currentIndent = wsIndent;
      currentMarker = marker;
    } else {
      if (currentParagraph) {
        // If current paragraph was a bullet item that ended with sentence punctuation, do not merge!
        if (prevIsBullet && prevEndsWithSentence) {
          mergedLines.push({ text: currentParagraph, wsIndent: currentIndent, marker: currentMarker });
          currentParagraph = line;
          currentIndent = wsIndent;
          currentMarker = "";
        } else if (LIST_MARKER_REGEX.test(currentParagraph) && prevEndsWithSentence) {
          mergedLines.push({ text: currentParagraph, wsIndent: currentIndent, marker: currentMarker });
          currentParagraph = line;
          currentIndent = wsIndent;
          currentMarker = "";
        } else {
          currentParagraph += " " + line;
        }
      } else {
        currentParagraph = line;
        currentIndent = wsIndent;
        currentMarker = "";
      }
    }
  }
  
  if (currentParagraph) {
    mergedLines.push({ text: currentParagraph, wsIndent: currentIndent, marker: currentMarker });
  }

  let lastNonBulletIndent = 0;
  for (let item of mergedLines) {
    let effectiveIndent = item.wsIndent;
    
    if (item.marker) {
      if (item.marker.match(/^[-•*○◎◆◇□■△▲▽▼·∙▪▫–—―]$/)) { 
        if (effectiveIndent === 0) {
          effectiveIndent = lastNonBulletIndent + 4;
        }
      } else { 
        const outlineMatch = item.marker.match(/^([0-9]+(\.[0-9]+)+)/);
        if (outlineMatch) {
          const nums = item.marker.match(/[0-9]+/g)?.length || 1;
          if (effectiveIndent === 0) effectiveIndent = (nums - 1) * 4;
        } else if (item.marker.match(/^[a-zA-Z가-힣]{1,2}[.)\]]?/)) {
          if (effectiveIndent === 0) effectiveIndent = 4;
        }
        lastNonBulletIndent = effectiveIndent;
      }
    } else { 
      lastNonBulletIndent = effectiveIndent;
    }
    
    const finalItem = { text: item.text, indent: effectiveIndent, originalMarker: item.marker };
    
    if (LIST_MARKER_REGEX.test(finalItem.text)) {
      result.push({ text: finalItem.text.replace(/\s+/g, ' '), indent: finalItem.indent });
    } else {
      const normalized = finalItem.text.replace(/\s+/g, ' ');
      const parts = normalized.split(/(?<=[.!?])\s+/);
      const abbreviationRegex = /(^|\s)(mr|mrs|ms|dr|prof|sr|jr|vs|etc|i\.e|e\.g)\.$/i;
      let currentSentence = "";
      for (const part of parts) {
        if (currentSentence) {
          currentSentence += " " + part;
        } else {
          currentSentence = part;
        }
        if (abbreviationRegex.test(currentSentence)) {
          continue;
        } else {
          result.push({ text: currentSentence, indent: finalItem.indent });
          currentSentence = "";
        }
      }
      if (currentSentence) {
        result.push({ text: currentSentence, indent: finalItem.indent });
      }
    }
  }
  
  return result.filter(s => s.text.trim().length > 0);
}

export function splitIntoSentences(text: string): string[] {
  const result: string[] = [];
  const lines = preprocessDocumentLines(text);
  
  const mergedLines: string[] = [];
  let currentParagraph = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      if (currentParagraph) {
        mergedLines.push(currentParagraph);
        currentParagraph = "";
      }
      continue;
    }
    
    const isBullet = BULLET_START_REGEX.test(line);
    const isMarker = LIST_MARKER_REGEX.test(line);
    const prevIsBullet = BULLET_START_REGEX.test(currentParagraph);
    const prevEndsWithSentence = /[.!?؛;:]$/.test(currentParagraph.trim());

    if (isBullet || isMarker) {
      if (currentParagraph) {
        mergedLines.push(currentParagraph);
        currentParagraph = "";
      }
      currentParagraph = line;
    } else {
      if (currentParagraph) {
        if ((prevIsBullet || isMarker) && prevEndsWithSentence) {
          mergedLines.push(currentParagraph);
          currentParagraph = line;
        } else {
          currentParagraph += " " + line;
        }
      } else {
        currentParagraph = line;
      }
    }
  }
  
  if (currentParagraph) {
    mergedLines.push(currentParagraph);
  }

  for (let line of mergedLines) {
    if (LIST_MARKER_REGEX.test(line)) {
      result.push(line.replace(/\s+/g, ' '));
    } else {
      // Normal line, split into sentences
      const normalized = line.replace(/\s+/g, ' ');
      const parts = normalized.split(/(?<=[.!?])\s+/);
      
      const abbreviationRegex = /(^|\s)(mr|mrs|ms|dr|prof|sr|jr|vs|etc|i\.e|e\.g)\.$/i;
      let currentSentence = "";
      
      for (const part of parts) {
        if (currentSentence) {
          currentSentence += " " + part;
        } else {
          currentSentence = part;
        }
        
        if (abbreviationRegex.test(currentSentence)) {
          continue;
        } else {
          result.push(currentSentence);
          currentSentence = "";
        }
      }
      
      if (currentSentence) {
        result.push(currentSentence);
      }
    }
  }
  
  return result.filter(s => s.trim().length > 0);
}

export async function renderPageToDataURL(arrayBuffer: ArrayBuffer, pageNum: number): Promise<string> {
  ensureWorker();
  const data = new Uint8Array(arrayBuffer.slice(0));
  try {
    const loadingTask = pdfjsLib.getDocument({ data });
    const pdf = await loadingTask.promise;
    if (pageNum < 1 || pageNum > pdf.numPages) throw new Error("Invalid page number");
    const page = await pdf.getPage(pageNum);
    // Use a higher scale for better resolution preview
    const scale = 1.5;
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    canvas.height = viewport.height;
    canvas.width = viewport.width;
    const renderContext = {
      canvasContext: context!,
      viewport: viewport
    };
    await page.render(renderContext as any).promise;
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch (err) {
    console.error("renderPageToDataURL Error:", err);
    throw err;
  }
}
