import { MultiCheckboxItem } from '../types';

/**
 * Parses existing cell data (plain text lines, bullet points, JSON, or markdown checkboxes)
 * into a list of MultiCheckboxItem.
 */
export function parseMultiCheckboxValue(val: any): MultiCheckboxItem[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.map((item, idx) => ({
      id: item?.id || String(idx),
      text: typeof item === 'string' ? item : item?.text || '',
      checked: typeof item === 'object' ? !!item?.checked : false,
    }));
  }
  const strVal = String(val).trim();
  if (!strVal) return [];

  // Try parsing JSON array
  if (strVal.startsWith('[') && strVal.endsWith(']')) {
    try {
      const parsed = JSON.parse(strVal);
      if (Array.isArray(parsed)) {
        return parsed.map((item, idx) => ({
          id: item?.id || String(idx),
          text: typeof item === 'string' ? item : item?.text || '',
          checked: typeof item === 'object' ? !!item?.checked : false,
        }));
      }
    } catch {
      // ignore
    }
  }

  // Parse line by line: handles bullet points (- / * / •), markdown checkboxes (- [x] / - [ ]), or plain lines
  const lines = strVal.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return lines.map((line, idx) => {
    // Check for markdown checkbox pattern: - [x], - [ ], * [x], [x], etc.
    const chkMatch = line.match(/^[-*•]?\s*\[([ xXvV])\]\s*(.*)$/);
    if (chkMatch) {
      const mark = chkMatch[1].toLowerCase();
      const isChecked = mark === 'x' || mark === 'v';
      return {
        id: String(idx),
        text: chkMatch[2].trim(),
        checked: isChecked,
      };
    }

    // Check for bullet point: - item, * item, • item
    const bulletMatch = line.match(/^[-*•]\s*(.*)$/);
    if (bulletMatch) {
      return {
        id: String(idx),
        text: bulletMatch[1].trim(),
        checked: false,
      };
    }

    return {
      id: String(idx),
      text: line,
      checked: false,
    };
  });
}

/**
 * Serializes MultiCheckboxItem array into a clean markdown checklist string:
 * - [ ] 해상보급 작전 수행
 * - [x] 액체 및 경화물 이송제어
 */
export function serializeMultiCheckboxValue(items: MultiCheckboxItem[]): string {
  if (!items || items.length === 0) return '';
  return items.map((it) => `- [${it.checked ? 'x' : ' '}] ${it.text}`).join('\n');
}
