/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Column, Requirement, OutfittingProjectMeta } from "../../types";

export const LEGACY_SAMPLE_OUTFITTING_IDS = new Set([
  "OUTFIT-001",
  "OUTFIT-002",
  "OUTFIT-003",
  "OUTFIT-004",
  "OUTFIT-005",
  "OUTFIT-006",
]);

export const INITIAL_OUTFITTING_PROJECTS: OutfittingProjectMeta[] = [];

export function buildOutfittingProjectColumns(
  projects: OutfittingProjectMeta[]
): Column[] {
  const cols: Column[] = [];
  projects.forEach((p) => {
    const groupTitle = p.name ? `${p.code} (${p.name})` : p.code;
    cols.push(
      {
        id: `${p.id}_status`,
        label: "진행현황",
        groupName: groupTitle,
        type: "text",
        width: 110,
        alignment: "center",
        isCustom: true,
        wordWrap: true,
      },
      {
        id: `${p.id}_history_summary`,
        label: "발신/수신 이력",
        groupName: groupTitle,
        type: "text",
        width: 170,
        alignment: "left",
        isCustom: true,
        wordWrap: true,
      },
      {
        id: `${p.id}_quote_amount`,
        label: "견적접수 금액",
        groupName: groupTitle,
        type: "text",
        width: 135,
        alignment: "right",
        isCustom: true,
        wordWrap: true,
      }
    );
  });
  return cols;
}

export const OUTFITTING_BASE_COLUMNS: Column[] = [
  {
    id: "equip_category",
    label: "계통 (분류)",
    groupName: "장비 및 사양",
    type: "text",
    width: 145,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "title",
    label: "장비명",
    groupName: "장비 및 사양",
    type: "text",
    width: 185,
    wordWrap: true,
  },
  {
    id: "rfq_spec_summary",
    label: "견적 요청 사양",
    groupName: "장비 및 사양",
    type: "text",
    width: 230,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "vendor_name",
    label: "업체명",
    groupName: "업체 및 연락처",
    type: "text",
    width: 165,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "vendor_equip_list",
    label: "취급 장비",
    groupName: "업체 및 연락처",
    type: "text",
    width: 185,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "primary_contact_name",
    label: "담당자",
    groupName: "업체 및 연락처",
    type: "text",
    width: 130,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "primary_contact_phone",
    label: "연락처",
    groupName: "업체 및 연락처",
    type: "text",
    width: 155,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "primary_contact_email",
    label: "이메일",
    groupName: "업체 및 연락처",
    type: "text",
    width: 185,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "project_name",
    label: "견적 프로젝트",
    groupName: "견적 및 발신/수신 이력",
    type: "text",
    width: 145,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "rfq_history",
    label: "발신/수신 히스토리",
    groupName: "견적 및 발신/수신 이력",
    type: "text",
    width: 200,
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "quote_amount",
    label: "견적접수 금액",
    groupName: "견적 및 발신/수신 이력",
    type: "text",
    width: 135,
    alignment: "right",
    isCustom: true,
    wordWrap: true,
  },
  {
    id: "handover_guide",
    label: "비고",
    groupName: "견적 및 발신/수신 이력",
    type: "text",
    width: 190,
    isCustom: true,
    wordWrap: true,
  },
];

export const INITIAL_OUTFITTING_COLUMNS: Column[] = [...OUTFITTING_BASE_COLUMNS];

// 샘플 데이터 전량 삭제 (빈 배열로 초기화)
export const INITIAL_OUTFITTING_REQUIREMENTS: Requirement[] = [];
