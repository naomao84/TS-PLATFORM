/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Requirement, Assignee, Column } from './types';

export const INITIAL_ASSIGNEES: Assignee[] = [
  { id: 'USR-001', name: '김민준', avatarUrl: '' },
  { id: 'USR-002', name: '이영희', avatarUrl: '' },
  { id: 'USR-003', name: '박서준', avatarUrl: '' },
  { id: 'USR-004', name: '최우식', avatarUrl: '' },
  { id: 'USR-005', name: '정지원', avatarUrl: '' },
  { id: 'USR-006', name: '강수민', avatarUrl: '' }
];

export const DEFAULT_COLUMNS: Column[] = [
  { id: 'id', label: 'Req.ID' },
  { id: 'custom_index', label: '순번', isCustom: true },
  { id: 'hierarchy_level', label: 'Lv.' },
  { id: 'serial_number', label: 'Serial Number', isCustom: true },
  { id: 'custom_en', label: 'Req.Description(영문)', isCustom: true },
  { id: 'title', label: 'Req.Description(국문)' },
  { id: 'priority', label: '우선순위' },
  { id: 'status', label: '상태' },
  { id: 'custom_role', label: '직능', isCustom: true, type: 'select', options: ['선체', '기장', '전장', '선장', '통신', '제어', '배관', '의장'] },
  { id: 'assignees', label: '담당자' },
  { id: 'review_result', label: '검토결과', isCustom: true },
  { id: 'query_ko', label: '질의(국문)', isCustom: true },
  { id: 'query_en', label: '질의(영문)', isCustom: true }
];

export const INITIAL_REQUIREMENTS: Requirement[] = [];

export const CE_EXAMPLE_COLUMNS: Column[] = [
  { id: 'id', label: 'Req.ID' },
  { id: 'apply', label: '적용', isCustom: true, type: 'checkbox' },
  { id: 'custom_index', label: '순번', isCustom: true },
  { id: 'status', label: '상태' },
  { id: 'role', label: '직능', isCustom: true },
  { id: 'assignees', label: '담당자' },
  { id: 'budget_code', label: '예산코드', isCustom: true },
  { id: 'wbs', label: 'wbs', isCustom: true },
  { id: 'item', label: 'item(국문)', isCustom: true },
  { id: 'spec_qty', label: '주요사양/세부 수량', isCustom: true },
  { id: 'currency', label: '화폐', isCustom: true },
  { id: 'maker', label: '제작사명', isCustom: true },
  { id: 'note', label: '비고', isCustom: true },
  { id: 'time_diff', label: '시점차이(개월수)', isCustom: true },
  { id: 'amount_quote', label: '금액(견적화폐)', isCustom: true, type: 'number' },
  { id: 'currency_quote', label: '화폐(견적)', isCustom: true }
];

const ceReqs: Requirement[] = Array.from({ length: 30 }, (_, i) => {
  const roles = ['선체', '기장', '전장', '선장', '통신', '제어', '배관', '의장'];
  const statuses: ('TODO' | 'IN_PROGRESS' | 'DONE')[] = ['TODO', 'IN_PROGRESS', 'DONE'];
  const makers = ['현대중공업', '삼성중공업', '한화오션', '두산엔진', 'ABB', 'Kongsberg'];
  
  const role = roles[i % roles.length];
  const status = statuses[i % 3];
  const currency = i % 2 === 0 ? 'USD' : (i % 3 === 0 ? 'EUR' : 'KRW');
  const wbs = `${(i % 7 + 1)}00`;
  const amount = String((i + 1) * 15000);
  const timeDiff = String(i % 12);

  return {
    id: `CE-${String(i + 1).padStart(3, '0')}`,
    title: `CE 항목 ${i + 1}`,
    dueDate: '',
    status,
    assignees: [INITIAL_ASSIGNEES[i % 6]],
    priority: 'MEDIUM',
    customColumns: {
      apply: i % 4 !== 0 ? 'true' : 'false',
      custom_index: String(i + 1),
      role: role,
      budget_code: `BGT-2024-${String(i + 1).padStart(3, '0')}`,
      wbs: wbs,
      item: `${role} 관련 장비 ${i + 1}`,
      spec_qty: `Spec-${i + 1} / ${i % 5 + 1} set`,
      currency: currency,
      maker: makers[i % makers.length],
      note: `비고 사항 ${i + 1}`,
      time_diff: timeDiff,
      amount_quote: (Number(amount) * 1.1).toFixed(0),
      currency_quote: currency
    }
  };
});

export const CE_EXAMPLE_REQUIREMENTS = ceReqs;

export const INFLATION_DATES_COLUMNS: Column[] = [
  { id: 'id', label: 'ID' },
  { id: 'title', label: '호선' },
  { id: 'ship_name', label: '호선명', isCustom: true, type: 'text' },
  { id: 'ship_type', label: '함종', isCustom: true, type: 'text' },
  { id: 'wc_date', label: 'W/C', isCustom: true, type: 'date' },
  { id: 'kl_date', label: 'K/L', isCustom: true, type: 'date' },
  { id: 'lc_date', label: 'L/C', isCustom: true, type: 'date' },
  { id: 'dl_date', label: 'D/L', isCustom: true, type: 'date' },
  { id: 'quote_date', label: '본함 견적일 기준', isCustom: true, type: 'date' },
  { id: 'show_in_timeline', label: '타임라인 표시', isCustom: true, type: 'checkbox' }
];

const shipReqs: Requirement[] = Array.from({ length: 30 }, (_, i) => {
  const shipTypes = ['수상함', '수중함', '지원함', '상선', '특수선'];
  return {
    id: `SHIP-${String(i + 1).padStart(3, '0')}`,
    title: `H${String(i + 1001).padStart(4, '0')}`,
    dueDate: '',
    status: 'DONE',
    assignees: [],
    priority: 'MEDIUM',
    customColumns: {
      ship_name: `호선명 ${i + 1}`,
      ship_type: shipTypes[i % shipTypes.length],
      show_in_timeline: 'true',
      wc_date: `201${i % 10}-09-15`,
      kl_date: `201${i % 10}-02-20`,
      lc_date: `201${i % 10}-08-30`,
      dl_date: `201${i % 10}-01-15`,
      quote_date: `2030-06-01`
    }
  };
});

export const INFLATION_DATES_REQUIREMENTS = shipReqs;

export const INFLATION_ESTIMATES_COLUMNS: Column[] = [
  { id: 'id', label: 'ID' },
  { id: 'ship_name', label: '호선명 (매치 키)', isCustom: true, type: 'text' },
  { id: 'item_name', label: '항목명', isCustom: true, type: 'text' },
  { id: 'amount', label: '견적 금액', isCustom: true, type: 'number' }
];

export const INFLATION_ESTIMATES_REQUIREMENTS: Requirement[] = [];

export const SHIP_INFO_COLUMNS: Column[] = [
  { id: 'spec_type', label: 'TYPE', isGroup: true },
  { id: 'spec_1', label: 'L.O.A', description: 'm', isRatioMode: true, ratioBaseProjectId: 'PROJ-002', decimalPlaces: 2 },
  { id: 'spec_2', label: 'L.B.P', description: 'm' },
  { id: 'spec_3', label: 'Breadth(max)', description: 'm', isRatioMode: true, ratioBaseProjectId: 'PROJ-002', decimalPlaces: 2 },
  { id: 'spec_4', label: 'Depth', description: 'm' },
  { id: 'spec_5', label: 'dd(Design d.)', description: 'm' },
  { id: 'spec_6', label: 'Cb at dd' },
  { id: 'spec_7', label: 'ds (scant d.)', description: 'm' },
  { id: 'spec_8', label: 'Cb at ds' },
  { id: 'spec_9', label: 'L/B' },
  { id: 'spec_10', label: 'L/D' },
  { id: 'spec_11', label: 'LxBxds' },
  { id: 'spec_12', label: 'Cargo Vol', description: 'm3' },
  { id: 'spec_13', label: 'LWT', description: 'ton' },
  { id: 'spec_14', label: 'PAYLOAD', description: 'ton' },
  { id: 'spec_15', label: 'LWT+PAYLOAD', description: 'ton' },
  { id: 'spec_16', label: 'Disp at dd', description: 'ton', isRatioMode: true, ratioBaseProjectId: 'PROJ-002', decimalPlaces: 2 },
  { id: 'spec_17', label: 'Propulsion system' },
  { id: 'spec_18', label: 'LWT VCG', description: 'm' },
  { id: 'spec_19', label: 'TRIAL POWER', description: 'BHP' },
  { id: 'spec_20', label: 'SPEED(Max.)', description: 'KTS' },
  { id: 'spec_21', label: 'SPEED(Crusing)', description: 'KTS' },
  { id: 'spec_22', label: 'Cruising Range', description: 'NM' },
  { id: 'spec_23', label: 'Hangar' }
];

export const SHIP_INFO_REQUIREMENTS: Requirement[] = [
  {
    id: 'PROJ-001',
    title: '프로젝트 1 (FFX-I 인천급)',
    status: 'DONE',
    priority: 'HIGH',
    assignees: [],
    dueDate: '',
    customColumns: {
      spec_type: 'FFX',
      spec_1: '114.0',
      spec_2: '105.0',
      spec_3: '14.0',
      spec_4: '7.5',
      spec_5: '3.8',
      spec_6: '0.48',
      spec_7: '4.2',
      spec_8: '0.49',
      spec_9: '7.50',
      spec_10: '14.00',
      spec_11: '6174',
      spec_12: '1200',
      spec_13: '2300',
      spec_14: '800',
      spec_15: '3100',
      spec_16: '2800',
      spec_17: 'CODOG',
      spec_18: '5.2',
      spec_19: '27000',
      spec_20: '30.0',
      spec_21: '18.0',
      spec_22: '4500',
      spec_23: '1대 (LYNX)'
    }
  },
  {
    id: 'PROJ-002',
    title: '프로젝트 2 (FFX-II 대구급)',
    status: 'DONE',
    priority: 'HIGH',
    assignees: [],
    dueDate: '',
    customColumns: {
      spec_type: 'FFX',
      spec_1: '122.0',
      spec_2: '113.0',
      spec_3: '14.2',
      spec_4: '7.8',
      spec_5: '4.15',
      spec_6: '0.49',
      spec_7: '4.5',
      spec_8: '0.50',
      spec_9: '7.96',
      spec_10: '14.49',
      spec_11: '7221',
      spec_12: '1450',
      spec_13: '2800',
      spec_14: '850',
      spec_15: '3650',
      spec_16: '3100',
      spec_17: 'CODLOG',
      spec_18: '5.4',
      spec_19: '42000',
      spec_20: '30.0',
      spec_21: '18.0',
      spec_22: '4500',
      spec_23: '1대 (AW159)'
    }
  },
  {
    id: 'PROJ-003',
    title: '프로젝트 3 (FFX-III 충남급)',
    status: 'IN_PROGRESS',
    priority: 'MEDIUM',
    assignees: [],
    dueDate: '',
    customColumns: {
      spec_type: 'FFX',
      spec_1: '129.0',
      spec_2: '120.0',
      spec_3: '14.8',
      spec_4: '8.2',
      spec_5: '4.4',
      spec_6: '0.50',
      spec_7: '4.8',
      spec_8: '0.51',
      spec_9: '8.11',
      spec_10: '14.63',
      spec_11: '8525',
      spec_12: '1700',
      spec_13: '3600',
      spec_14: '950',
      spec_15: '4550',
      spec_16: '3600',
      spec_17: 'CODLOG',
      spec_18: '5.6',
      spec_19: '45000',
      spec_20: '30.0',
      spec_21: '18.0',
      spec_22: '4500',
      spec_23: '1대 (MH-60R)'
    }
  },
  {
    id: 'PROJ-004',
    title: '프로젝트 4 (KDX-II 이순신급)',
    status: 'DONE',
    priority: 'MEDIUM',
    assignees: [],
    dueDate: '',
    customColumns: {
      spec_type: 'KDX',
      spec_1: '150.0',
      spec_2: '140.0',
      spec_3: '17.4',
      spec_4: '9.5',
      spec_5: '4.8',
      spec_6: '0.52',
      spec_7: '5.2',
      spec_8: '0.53',
      spec_9: '8.05',
      spec_10: '14.74',
      spec_11: '12678',
      spec_12: '2200',
      spec_13: '4500',
      spec_14: '1200',
      spec_15: '5700',
      spec_16: '4400',
      spec_17: 'CODOG',
      spec_18: '6.1',
      spec_19: '58000',
      spec_20: '30.0',
      spec_21: '18.0',
      spec_22: '5500',
      spec_23: '2대 (Super Lynx)'
    }
  }
];

