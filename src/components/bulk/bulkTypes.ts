/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Column, Requirement } from "../../types";

export interface BulkMetrics {
  usdKrw: number;
  usdEur: number;
  usdJpy: number;
  usdGbp: number;
  inflationRate: number;      // 연간 물가상승률 (기본 3.0%)
  discountRate?: number;      // 현가화 할인율/이자율 (%)
  baseYear: number;           // 기준 연도 (예: 2024)
  targetYear: number;         // 발주/목표 연도 (예: 2030)
  targetDate?: string;        // 발주 시점(예상) 날짜 (호선일정 '본함 견적일 기준' 연동)
  laborRatio?: number;        // 노무비율 (%)
  indirectRatio?: number;     // 간접비율 (%)
  inflationRatesList?: { word: string; rate: number; baseShip?: string; note?: string }[]; // 호선별 연간 물가지수 목록
}

export interface BulkSubTabData {
  id: string;
  name: string;
  requirements: Requirement[];
  columns: Column[];
}

export interface BulkAnalysisStore {
  activeSubTab: string; // 'analysis' | 'hull' | 'paint' | ...
  metrics: BulkMetrics;
  notes: {
    common: string;
    [subTabId: string]: string;
  };
  subTabs: Record<string, { requirements: Requirement[]; columns: Column[] }>;
}
