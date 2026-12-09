
export interface TableRowMeta {
  headers: string[];           // 열 제목 (예: ['항목', '상세 요건', '비고'])
  cells: string[];             // 데이터 셀 (예: ['비상발전기', '450V 250kW...', '선급규정'])
  colWidthRatios: number[];    // 열 비율 백분율 (예: [25, 55, 20])
  rawCells?: string[];         // 원문 영문 데이터 셀
}

export interface Requirement {
  serialNumber?: string;
  id: string;
  no?: string;
  reqId?: string;
  text: string;
  translatedText?: string;
  translationLocked?: boolean;
  wbsGroup: string;
  assignee: string;
  headingLevel?: number;
  parentId?: string;
  status?: string;
  debugInfo?: { reason?: string; y_gap?: number; x_indent?: number };
  contentType?: 'text' | 'table' | 'image';
  tableData?: string[][];
  translatedTableData?: string[][];   // 번역된 2D 국문 표
  tableSummary?: string;              // 표 1줄 핵심 요약문
  colWidthRatios?: number[];          // 표 열 너비 비율 (%)
  isTableFlattened?: boolean;         // 단문화된 자식 행 여부
  parentTableId?: string;             // 소속 마스터 표 REQ-ID
  tableRowMeta?: TableRowMeta;        // 인라인 미니 그리드용 메타데이터
  caption?: string;
  assetPath?: string;
  pageNumber?: number;
  llmDecision?: {
    chapter?: string;
    section?: string;
    rationale?: string;
    confidence?: number;
  };
  isBrokenCandidate?: boolean;
}

export interface GlossaryEntry {
  id: string;
  term: string;
  translation: string;
  wbsGroup?: string;
  assignedLetter?: string;
}

export const WBS_GROUPS = ['000그룹', '100그룹', '200그룹', '300그룹', '400그룹', '500그룹', '600그룹', '700그룹', '추가항목'];
