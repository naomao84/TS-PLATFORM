/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from "react";
import { createPortal } from "react-dom";
import {
  X,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Users,
  Sparkles,
  Layers,
} from "lucide-react";

export interface AgentIssueGroup {
  agentId: string;
  agentName: string;
  role: string;
  issues: { no: number; title: string; detail: string; linkedImprovementNo: number }[];
}

export interface ImprovementItem {
  no: number;
  category: string;
  title: string;
  description: string;
  resolvedIssueNumbers: number[];
}

export const TEN_AGENT_ISSUES: AgentIssueGroup[] = [
  {
    agentId: "AG-01",
    agentName: "Agent 1 · 스프레드시트 가독성 및 타이포그래피 전문가",
    role: "셀 밀도, 수직 숫자 정렬, 증감사유(노트) 표시 방식 검수",
    issues: [
      { no: 1, title: "금액 하단 인라인 노트로 인한 행 높이 불규칙", detail: "금액 아래에 증감사유 텍스트가 상시 노출되어 행 높이가 들쭉날쭉해지고 수직 숫자 스캔이 방해됨", linkedImprovementNo: 1 },
      { no: 2, title: "노트 유무의 직관적 시각 표식 부족", detail: "인라인 텍스트를 숨기면 어느 셀에 증감 사유가 기록되어 있는지 즉시 식별하기 어려움", linkedImprovementNo: 1 },
      { no: 3, title: "노트 내용 확인을 위한 마우스 호버(Hover) 툴팁 부재", detail: "클릭하지 않고 마우스만 올려도 전체 사유와 작성 정보를 볼 수 있는 플로팅 팝업이 필요함", linkedImprovementNo: 1 },
      { no: 4, title: "소수점 및 천단위 콤마 편집 중 커서 튐 현상", detail: "숫자 입력 중 실시간 포맷팅으로 인해 백스페이스나 소수점 입력 시 커서가 끝으로 이동함", linkedImprovementNo: 5 },
      { no: 5, title: "간단한 사칙연산(예: 45000+2500) 셀 직접 입력 미지원", detail: "견적 실무자가 셀 안에서 바로 덧셈·곱셈 수식을 쳐서 값을 넣을 수 없음", linkedImprovementNo: 5 },
    ],
  },
  {
    agentId: "AG-02",
    agentName: "Agent 2 · 정보 계층 및 컬러 시스템 아키텍트",
    role: "대분류·중분류·합계·입력셀의 색상 및 표면 대비 검수",
    issues: [
      { no: 6, title: "대분류 그룹(재료비·노무비·경비) 간 시각적 색상 구분 미흡", detail: "모든 그룹 행이 동일한 회색 톤으로 표현되어 원가 블록 경계가 한눈에 들어오지 않음", linkedImprovementNo: 2 },
      { no: 7, title: "수기 입력 가능 셀과 자동 계산(합산) 셀의 배경 구분 부재", detail: "사용자가 어느 셀을 직접 수정할 수 있고 어느 셀이 자동 수식인지 즉각 구분하기 어려움", linkedImprovementNo: 2 },
      { no: 8, title: "제조원가·총원가·계약금액·손익(율) 요약 행의 강조도 부족", detail: "최하단 핵심 재무 결과 행이 일반 소계 행과 유사해 최종 결론 가독성이 떨어짐", linkedImprovementNo: 2 },
      { no: 9, title: "중분류(설계비)와 2단계 하위 항목(설계공수·연동비) 들여쓰기 안내선 부재", detail: "트리 계층 구조의 연결선(Tree Guide Line)이 없어 상하위 종속 관계 파악이 느림", linkedImprovementNo: 3 },
      { no: 10, title: "본함(기준선) 열과 일반 비교선 열의 세로 경계선 강조 부족", detail: "가로 스크롤 시 기준이 되는 본함 열과 비교 대상 열의 시각적 경계가 약함", linkedImprovementNo: 2 },
    ],
  },
  {
    agentId: "AG-03",
    agentName: "Agent 3 · 프로젝트 생성 및 호선 데이터 연동 엔지니어",
    role: "비교 프로젝트 추가 워크플로우 및 타 탭 제원 연동 검수",
    issues: [
      { no: 11, title: "프로젝트 추가 버튼 클릭 시 설정 없이 단순 빈 이름 열만 즉시 생성됨", detail: "프로젝트명, 제원(LxBxD), 환율, 기준연도를 설정하며 생성하는 마법사 모달이 없음", linkedImprovementNo: 4 },
      { no: 12, title: "호선기본정보 탭의 프로젝트 제원(LxBxD) 불러오기 미연동", detail: "이미 호선기본정보 탭에 입력된 함정 제원을 선가 비교 탭으로 원클릭 반입할 수 없음", linkedImprovementNo: 4 },
      { no: 13, title: "신규 프로젝트 추가 시 선체 용적비(LxBxD) 비례 초기 선가 자동 추정 부재", detail: "제원 차이를 반영하여 강재·벌크·공수를 초기 스케일링해주는 스마트 추정 기능이 없음", linkedImprovementNo: 4 },
      { no: 14, title: "표 우측 끝에 직관적인 [+ 프로젝트 열 추가] 헤더 버튼 부재", detail: "상단 툴바까지 올라가지 않고 시트 우측 끝에서 바로 열을 추가할 수 있어야 함", linkedImprovementNo: 4 },
      { no: 15, title: "프로젝트별 표시/숨김(비교 대상 체크박스 필터) 기능 부재", detail: "다수의 프로젝트를 등록해 두고 원하는 2~3개 프로젝트만 선택해 비교하는 필터가 없음", linkedImprovementNo: 10 },
    ],
  },
  {
    agentId: "AG-04",
    agentName: "Agent 4 · 원가 편차(Variance) 및 벤치마킹 분석가",
    role: "본함 대비 증감액·증감률 및 히트맵 시각화 검수",
    issues: [
      { no: 16, title: "비교 프로젝트 셀에서 본함 대비 증감액(Δ) 즉시 확인 불가", detail: "각 항목이 본함보다 얼마 더 비싼지/저렴한지 셀 내부 배지로 바로 볼 수 없음", linkedImprovementNo: 6 },
      { no: 17, title: "원가 초과/절감 항목에 대한 조건부 색상 히트맵(Heatmap) 부재", detail: "본함 대비 원가가 크게 상승한 항목을 색상 농도로 강조하는 히트맵 모드가 없음", linkedImprovementNo: 6 },
      { no: 18, title: "제원(LxBxD) 용적 당 단가($/m³) 및 공수 당 단가 보조 지표 부재", detail: "선박 크기가 다를 때 단순 총액 비교 외에 용적(L×B×D) 대비 원가 효율 지표가 필요함", linkedImprovementNo: 11 },
      { no: 19, title: "상단 KPI 요약 리본(본함 총원가, 계약선가, 영업이익률, 최저/최고 비교선) 부재", detail: "시트를 스크롤하기 전에 핵심 경영 지표를 1초 만에 파악할 수 있는 요약 바가 없음", linkedImprovementNo: 7 },
      { no: 20, title: "폭포수(Waterfall) 차트에서 항목 클릭 시 해당 스프레드시트 행 포커스 미연동", detail: "차트 막대를 클릭했을 때 아래 시트의 해당 원가 행이 자동 선택·하이라이트되지 않음", linkedImprovementNo: 12 },
    ],
  },
  {
    agentId: "AG-05",
    agentName: "Agent 5 · 환율 시뮬레이션 및 금융 리스크 분석가",
    role: "프로젝트별 환율 변화 감지 및 동일 환율 보정 UX 검수",
    issues: [
      { no: 21, title: "동일 환율 보정 시뮬레이션 ON 상태에서 셀 금액 직접 수정 차단됨", detail: "보정 모드가 켜져 있어도 기준 금액을 수정하거나 원화 비중을 바로 조정할 수 있어야 함", linkedImprovementNo: 8 },
      { no: 22, title: "항목별 원화(KRW) 연동 비중(%)을 시트에서 직관적으로 확인·조절하기 어려움", detail: "환율 민감도의 핵심인 항목별 원화 비중(%) 배지가 시트 항목열에 표시되지 않음", linkedImprovementNo: 8 },
      { no: 23, title: "프로젝트 헤더의 적용 환율 변경 시 빠른 프리셋(±10원, ±50원) 조절 버튼 부재", detail: "개별 프로젝트 환율의 민감도를 즉시 테스트할 수 있는 미세 증감 버튼이 필요함", linkedImprovementNo: 9 },
      { no: 24, title: "보정 전 원래 금액과 환율 보정 후 금액의 동시 비교 가독성 부족", detail: "동일 환율 보정 시 원래 금액과 보정 증감분(Δ)을 깔끔한 배지로 병기해야 함", linkedImprovementNo: 8 },
      { no: 25, title: "손익분기(BEP) 환율 도달 위험도 경고 배지 부재", detail: "적용 환율이 BEP 환율에 근접하거나 적자 구간일 때 시각적 경고 표시가 필요함", linkedImprovementNo: 9 },
    ],
  },
  {
    agentId: "AG-06",
    agentName: "Agent 6 · 외부 탭(CE 대시보드 / 벌크재 분석) 연동 검수관",
    role: "본함 장비·벌크 실시간 연동 상태 및 동기화 검증",
    issues: [
      { no: 26, title: "본함 장비/벌크 연동 시 원본 탭의 컬럼명과 적용 여부가 배지에 축약되어 잘림", detail: "연동 배지에 마우스를 올렸을 때 원본 탭명, 컬럼명, 환산 전후 금액을 상세 표시해야 함", linkedImprovementNo: 13 },
      { no: 27, title: "본함 외 비교 프로젝트에서 수기 입력 중임을 알리는 명확한 가이드 부족", detail: "본함은 외부 연동, 타 프로젝트는 수기 입력이라는 규칙을 툴팁과 배지로 명확히 안내해야 함", linkedImprovementNo: 13 },
      { no: 28, title: "외부 탭 데이터가 0원일 때 기존 추정치 유지 여부 안내 메시지 부족", detail: "CE 탭이나 벌크 탭에 아직 데이터가 없을 때 기본 추정값을 유지한다는 설명이 필요함", linkedImprovementNo: 13 },
      { no: 29, title: "본함의 연동 금액을 타 비교 프로젝트의 기준값으로 원클릭 복사하는 기능 부재", detail: "본함 연동 금액을 비교선의 초기 수기 입력값으로 빠르게 복사하는 액션이 있으면 편리함", linkedImprovementNo: 13 },
      { no: 30, title: "연동 설정 모달에서 원본 컬럼들의 합계 비교 바(Visual Bar) 부재", detail: "CE 대시보드 및 벌크재 분석 탭의 여러 컬럼 합계 크기를 시각적으로 비교하며 선택할 수 있어야 함", linkedImprovementNo: 13 },
    ],
  },
  {
    agentId: "AG-07",
    agentName: "Agent 7 · 연동비(USD/MH) 및 공수(M/H) 산출 검수관",
    role: "연도별 원화 임률 관리 팝업 및 노무비·설계비 계산 검증",
    issues: [
      { no: 31, title: "시트의 연동비(USD/MH) 셀에서 연도만 바로 바꿀 수 있는 인라인 퀵 셀렉터 부재", detail: "팝업을 열지 않고도 셀 옆의 연도 배지를 클릭해 2024~2030년 단가를 즉시 전환할 수 있으면 편리함", linkedImprovementNo: 14 },
      { no: 32, title: "생산공수·설계공수 변경 시 노무비·설계비 산출 과정(공수 × 단가) 툴팁 부재", detail: "노무비와 설계비 합계 셀에 마우스를 올리면 '540,000 MH × $60.14/MH' 계산식이 표시되어야 함", linkedImprovementNo: 14 },
      { no: 33, title: "연동비 팝업에서 전체 프로젝트의 연도별 연동 현황 매트릭스 한눈에 보기 부족", detail: "어느 프로젝트가 몇 년도 생산/설계 단가를 쓰고 있는지 팝업 상단에 요약 표시해야 함", linkedImprovementNo: 14 },
      { no: 34, title: "보증수리비 및 중개수수료를 계약금액 대비 비율(%)로 자동 연동하는 옵션 부재", detail: "보증수리비(예: 1.3%)나 중개수수료(예: 1.0%)를 비율로 입력해 자동 계산하는 편의 기능 필요", linkedImprovementNo: 15 },
      { no: 35, title: "수기 오버라이드된 그룹 합계 셀의 시각적 구분(주황색 점선/배지) 미흡", detail: "자동 합산이 아닌 수기 덮어쓰기 상태일 때 명확한 배지와 원클릭 복원 버튼을 제공해야 함", linkedImprovementNo: 15 },
    ],
  },
  {
    agentId: "AG-08",
    agentName: "Agent 8 · 엑셀 호환성 및 키보드 생산성 엔지니어",
    role: "단축키 이동, 클립보드 복사/붙여넣기, 필터링 검수",
    issues: [
      { no: 36, title: "키보드 방향키(↑↓←→) 및 Enter 키를 통한 셀 간 빠른 포커스 이동 미지원", detail: "마우스 클릭 없이 키보드만으로 상하좌우 셀을 이동하며 연속 입력할 수 있어야 함", linkedImprovementNo: 16 },
      { no: 37, title: "엑셀(Excel)에서 복사한 다중 행/열 데이터 붙여넣기(Ctrl+V) 미지원", detail: "비교 프로젝트의 원가 데이터를 엑셀에서 드래그 복사해 시트에 바로 붙여넣을 수 있어야 함", linkedImprovementNo: 16 },
      { no: 38, title: "원가 비교 항목 빠른 검색 및 카테고리(재료비/노무비/경비/요약) 필터 탭 부재", detail: "원하는 원가 그룹만 모아보거나 항목명을 빠르게 필터링하는 컨트롤이 필요함", linkedImprovementNo: 17 },
      { no: 39, title: "전체 그룹 일괄 펼치기 / 일괄 접기 원클릭 버튼 부재", detail: "대분류 요약만 보거나 세부 항목 전체를 한 번에 펼치는 버튼이 좌측 상단에 필요함", linkedImprovementNo: 3 },
      { no: 40, title: "JSON 번들 파일 불러오기(Import) 버튼이 상단 툴바에 노출되지 않음", detail: "내보낸 선가 비교 JSON 번들을 다시 불러와 복원할 수 있는 가져오기 버튼이 필요함", linkedImprovementNo: 18 },
    ],
  },
  {
    agentId: "AG-09",
    agentName: "Agent 9 · 인터랙티브 차트 및 시각 분석 디자이너",
    role: "4종 차트 가독성, 증감사유 카드 뷰, 반응형 레이아웃 검수",
    issues: [
      { no: 41, title: "우측 증감사유 비교 카드에서 노트 편집 시 팝오버와 실시간 양방향 하이라이트 부족", detail: "시트에서 호버/선택한 행과 우측 증감사유 카드가 시각적으로 강하게 연결되어야 함", linkedImprovementNo: 12 },
      { no: 42, title: "차트 영역을 전체 폭(12컬럼)으로 확대해서 볼 수 있는 레이아웃 토글 부재", detail: "프로젝트 수가 많아질 때 차트를 넓게 펼쳐 볼 수 있는 확대 토글이 필요함", linkedImprovementNo: 12 },
      { no: 43, title: "폭포수(Waterfall) 차트에 본함 대비 총원가 증감액 및 증감률 요약 배지 부재", detail: "차트 상단에 본함 대비 총 얼마(+/-)가 차이 나는지 핵심 요약 수치를 명시해야 함", linkedImprovementNo: 12 },
      { no: 44, title: "비율(%) 미니 바의 색상이 원가 그룹(재료비/노무비/경비) 특성과 연동되지 않음", detail: "재료비는 인디고, 노무비는 시안, 경비는 앰버, 손익은 에메랄드/로즈로 색상을 일치시켜야 함", linkedImprovementNo: 2 },
      { no: 45, title: "테이블 가로 스크롤 시 우측 끝 열 그림자 및 스크롤 가이드 부족", detail: "다수 프로젝트 열이 있을 때 좌우 고정열 경계에 입체 그림자를 적용해 가독성을 높여야 함", linkedImprovementNo: 19 },
    ],
  },
  {
    agentId: "AG-10",
    agentName: "Agent 10 · 다중 사용자 협업 및 오프라인 안정성 감사관",
    role: "Tauri 파일 영속성, 셀 잠금 표시, 변경 초기화 및 감사 리포트 검수",
    issues: [
      { no: 46, title: "타 사용자가 특정 프로젝트 셀 편집 중일 때 셀 테두리 및 잠금 배지 시인성 개선 필요", detail: "다중 사용자 동시 접속 시 잠긴 셀을 명확히 표시하고 중복 덮어쓰기를 방지해야 함", linkedImprovementNo: 20 },
      { no: 47, title: "증감 사유 팝오버 편집 시에도 셀 단위 잠금(Item Lock) 연동 필요", detail: "금액뿐만 아니라 증감 사유 메모를 작성할 때도 백엔드 셀 잠금이 작동해야 안전함", linkedImprovementNo: 20 },
      { no: 48, title: "샘플/초기 데이터로 안전하게 되돌리는 초기화(Reset) 안전장치 부재", detail: "시뮬레이션 테스트 후 초기 기준 데이터로 복원할 수 있는 버튼이 필요함", linkedImprovementNo: 18 },
      { no: 49, title: "Tauri 네이티브 번들 불러오기(import_ship_price_bundle) UI 연동 필요", detail: "백엔드에 구현된 번들 로드 명령을 프론트엔드 버튼과 연결해 오프라인 파일 교환을 완성해야 함", linkedImprovementNo: 18 },
      { no: 50, title: "10인 에이전트 전수 검사 결과(50개 문제점 및 20개 개선안) 상시 확인 뷰어 부재", detail: "사용자가 앱 내에서 언제든 50대 분석 항목과 20대 적용 기능을 점검할 수 있는 모달 필요", linkedImprovementNo: 20 },
    ],
  },
];

export const TWENTY_IMPROVEMENTS: ImprovementItem[] = [
  {
    no: 1,
    category: "노트/사유 UX 혁신",
    title: "셀 하단 인라인 노트 제거 및 마우스 호버(Hover) 플로팅 팝업 + 클릭 편집기 전환",
    description: "금액 아래에 노트가 상시 노출되어 행 높이와 숫자 정렬을 해치던 문제를 해결했습니다. 노트가 있는 셀에는 우측 상단 코너 마커와 하이라이트 아이콘만 표시하고, 마우스를 올리면 즉시 플로팅 툴팁 팝업으로 전체 증감 사유를 보여주며 클릭 시 깔끔한 팝오버 편집기가 열립니다.",
    resolvedIssueNumbers: [1, 2, 3],
  },
  {
    no: 2,
    category: "스프레드시트 컬러/계층 구분",
    title: "원가 그룹별(재료비·노무비·경비·제조원가·총원가·손익) 시맨틱 컬러 코딩 및 입력/수식 셀 표면 분리",
    description: "재료비(Indigo), 노무비(Cyan), 경비(Amber), 제조원가/총원가(Deep Slate Summary), 계약금액(Sky), 손익(Emerald/Rose)별로 행 배경과 좌측 포인트 보더, 비율 게이지 바 색상을 명확히 구분하고, 수기 입력 셀과 자동 계산 셀의 표면 질감을 분리했습니다.",
    resolvedIssueNumbers: [6, 7, 8, 10, 44],
  },
  {
    no: 3,
    category: "트리 계층 구조 시인성",
    title: "다단계 트리 가이드 라인(Tree Connector) 및 전체 그룹 일괄 펼치기/접기 컨트롤",
    description: "대분류(1.0) → 중분류(3.2 설계비) → 세부항목(3.2.1 설계공수) 간의 트리 연결선을 시각화하고, 항목 헤더에 전체 그룹 일괄 접기/펼치기 버튼을 추가했습니다.",
    resolvedIssueNumbers: [9, 39],
  },
  {
    no: 4,
    category: "프로젝트 추가 마법사",
    title: "신규 프로젝트 추가 마법사 모달 (호선기본정보 탭 제원 연동 & L×B×D 용적비 자동 스케일링)",
    description: "단순 열 추가 대신 전용 마법사 모달을 통해 프로젝트명, 제원(L×B×D), 환율, 기준연도를 설정하고, 호선기본정보 탭에서 호선 제원을 불러오거나 기준선 대비 선체 용적비(L×B×D) 비례로 초기 원가를 자동 추정하여 생성합니다. 시트 우측 끝에도 빠른 [+] 열 추가 버튼을 배치했습니다.",
    resolvedIssueNumbers: [11, 12, 13, 14],
  },
  {
    no: 5,
    category: "숫자 셀 입력 엔진",
    title: "포커스 분리형 숫자 입력기 및 인라인 사칙연산(예: 1200+350) 자동 계산 지원",
    description: "셀 편집 중에는 천단위 콤마로 인한 커서 튐 현상이 없도록 원시 숫자와 수식 입력을 지원하고, Enter 또는 포커스 해제 시 콤마 포맷팅과 사칙연산 계산이 반영되도록 개선했습니다.",
    resolvedIssueNumbers: [4, 5],
  },
  {
    no: 6,
    category: "본함 대비 편차 & 히트맵",
    title: "본함 대비 증감액/증감률(Δ) 인라인 배지 및 원가 편차 히트맵(Heatmap) 모드",
    description: "비교 프로젝트의 각 원가 항목이 본함 대비 얼마나 높은지(▲ Rose) 또는 낮은지(▼ Emerald) 셀 내부에 편차 배지와 배경 히트맵 농도로 직관적으로 표현하는 토글 기능을 추가했습니다.",
    resolvedIssueNumbers: [16, 17],
  },
  {
    no: 7,
    category: "핵심 KPI 요약 리본",
    title: "상단 Executive KPI 요약 카드 스트립 (본함 총원가·계약선가·손익률·환율 민감도 요약)",
    description: "시트 상단에 본함 기준 총원가, 추정 계약금액, 영업이익률(%), 최저원가 비교선, 환율 10원 변동 시 원가 영향액을 한눈에 보여주는 요약 리본을 배치했습니다.",
    resolvedIssueNumbers: [19],
  },
  {
    no: 8,
    category: "환율 보정 & 원화 비중",
    title: "항목별 원화(KRW) 비중 배지 표시 및 동일 환율 보정 시 원본 금액·보정 편차 동시 비교",
    description: "각 항목의 원화 연동 비중(%)을 항목열에서 바로 확인하고, 동일 환율 보정 시뮬레이션 활성화 시 보정 금액과 원래 금액 대비 증감분(Δ)을 동시에 선명하게 표시합니다.",
    resolvedIssueNumbers: [21, 22, 24],
  },
  {
    no: 9,
    category: "프로젝트 환율 컨트롤",
    title: "프로젝트별 환율 미세 조정(±10원) 버튼 및 손익분기(BEP) 환율 안전마진 표시",
    description: "시트 상단 적용 환율 행에서 프로젝트별 환율을 ±10원 단위로 즉시 조정하며 테스트할 수 있고, 각 프로젝트의 BEP 환율 대비 안전마진을 컬러로 표시합니다.",
    resolvedIssueNumbers: [23, 25],
  },
  {
    no: 10,
    category: "프로젝트 비교 필터",
    title: "프로젝트 열 표시/숨김 멀티 셀렉트 필터칩 바",
    description: "등록된 여러 비교 프로젝트 중 원하는 프로젝트 열만 선택적으로 켜고 끄며 집중 비교할 수 있는 상단 필터칩 바를 추가했습니다.",
    resolvedIssueNumbers: [15],
  },
  {
    no: 11,
    category: "선체 용적당 단가 지표",
    title: "제원(L×B×D) 용적지수 자동 산출 및 용적당 총원가($/m³) 효율 지표 제공",
    description: "제원 입력값에서 L×B×D 입방수를 자동 파싱하여 본함 대비 용적 비율(%)과 단위 용적당 선가($/m³) 비교 지표를 제공합니다.",
    resolvedIssueNumbers: [18],
  },
  {
    no: 12,
    category: "차트-시트 양방향 연동",
    title: "차트 클릭 시 시트 행 자동 포커스 및 차트 전체폭(Full-Width) 확대 뷰 토글",
    description: "폭포수 차트나 우측 사유 카드를 클릭하면 시트의 해당 행이 즉시 하이라이트되며, 차트 영역을 전체 폭으로 넓혀 볼 수 있는 확장 버튼을 추가했습니다.",
    resolvedIssueNumbers: [20, 41, 42, 43],
  },
  {
    no: 13,
    category: "CE / 벌크재 탭 연동 고도화",
    title: "본함 외부 탭(CE/벌크) 연동 상세 호버 툴팁 및 비교 프로젝트로의 기준값 복사 기능",
    description: "본함의 장비(CE 연동) 및 벌크(벌크재 분석 연동) 배지에 마우스를 올리면 연동된 탭·컬럼 정보를 상세히 보여주고, 연동 모달 내에서 각 컬럼의 합계 크기를 시각적 바로 비교할 수 있습니다.",
    resolvedIssueNumbers: [26, 27, 28, 29, 30],
  },
  {
    no: 14,
    category: "연동비(USD/MH) 퀵 바인딩",
    title: "노무비/설계비 산출식(공수 × 단가) 호버 툴팁 및 셀 내 연도별 연동비 빠른 전환",
    description: "노무비와 설계비 셀에 마우스를 올리면 '공수(M/H) × 연동비(USD/MH)' 상세 계산식을 팝업으로 보여주고, 연동비 셀에서 연도 배지를 클릭해 즉시 팝업 연동 연도를 변경할 수 있습니다.",
    resolvedIssueNumbers: [31, 32, 33],
  },
  {
    no: 15,
    category: "그룹 수식 & 오버라이드 관리",
    title: "자동 합산(∑) vs 수기 오버라이드(✎) 상태 배지 구분 및 원클릭 자동계산 복원",
    description: "그룹 합계 행이 자동 계산 중인지 수기로 덮어썼는지 명확한 색상 배지로 구분하고, 수기 입력 상태에서도 1클릭으로 자동 합산 수식으로 복원할 수 있습니다.",
    resolvedIssueNumbers: [34, 35],
  },
  {
    no: 16,
    category: "엑셀 붙여넣기 & 키보드 이동",
    title: "키보드 방향키(↑↓←→/Enter) 셀 포커스 이동 및 엑셀 다중 셀 붙여넣기(Ctrl+V) 지원",
    description: "스프레드시트 셀 간 방향키 및 Enter 이동을 지원하고, 엑셀에서 복사한 다중 행/열 수치 데이터를 선택한 셀 위치부터 즉시 붙여넣을 수 있습니다.",
    resolvedIssueNumbers: [36, 37],
  },
  {
    no: 17,
    category: "원가 카테고리 필터 & 검색",
    title: "원가 그룹별(전체/재료비/노무비/경비/요약) 빠른 필터 탭 및 항목명 실시간 검색",
    description: "시트 상단에서 특정 원가 그룹만 필터링하거나 항목명을 검색하여 원하는 비교 행을 즉시 찾을 수 있습니다.",
    resolvedIssueNumbers: [38],
  },
  {
    no: 18,
    category: "번들 입출력 & 데이터 복원",
    title: "Tauri 네이티브/웹 JSON 번들 불러오기(Import) 및 초기 샘플 데이터 복원 기능",
    description: "JSON 번들 저장뿐만 아니라 파일 불러오기(Import)와 초기 데이터 리셋 기능을 툴바에 배치하여 시나리오 파일 교환을 지원합니다.",
    resolvedIssueNumbers: [40, 48, 49],
  },
  {
    no: 19,
    category: "고정열 입체 스크롤 UX",
    title: "좌측 고정 항목열 그림자 분리 및 본함 고정 하이라이트 보더 적용",
    description: "다수의 비교 프로젝트 열을 가로 스크롤할 때 좌측 비교 항목열과 본함 열의 경계가 흐려지지 않도록 입체 보더와 고정 배경을 강화했습니다.",
    resolvedIssueNumbers: [45],
  },
  {
    no: 20,
    category: "다중 사용자 잠금 & 10인 에이전트 감사 뷰어",
    title: "금액·증감사유 편집 시 실시간 셀 잠금(Item Lock) 연동 및 10인 에이전트 50대 진단 뷰어 내장",
    description: "금액과 증감사유 팝오버 편집 시 모두 백엔드 셀 잠금을 획득하여 다중 사용자 충돌을 방지하고, 언제든 50개 문제점 분석과 20개 개선 내역을 열람할 수 있는 감사 모달을 내장했습니다.",
    resolvedIssueNumbers: [46, 47, 50],
  },
];

interface ShipPriceAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function ShipPriceAuditModal({
  isOpen,
  onClose,
}: ShipPriceAuditModalProps) {
  const [activeTab, setActiveTab] = useState<"improvements" | "issues">(
    "improvements"
  );

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="bg-brand-surface border border-brand-outline rounded-xl shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden text-brand-on-surface">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-brand-surface-low border-b border-brand-outline">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-brand-on-surface">
                10인 에이전트 UI/UX 전수 검사 리포트 (50대 문제점 도출 및 20대 고도화 적용 완료)
              </h2>
              <p className="text-xs text-brand-on-surface-variant">
                선가 비교 분석 탭의 가독성, 마우스 호버 노트 팝업, 프로젝트 추가 마법사, 스프레드시트 색상 구분 등 20개 핵심 개선안이 모두 반영되었습니다.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-high transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-nav */}
        <div className="px-6 py-3 bg-brand-surface-high/50 border-b border-brand-outline flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("improvements")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "improvements"
                  ? "bg-brand-primary text-white"
                  : "bg-brand-surface text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>도출 및 적용된 20대 핵심 개선방안</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("issues")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === "issues"
                  ? "bg-brand-primary text-white"
                  : "bg-brand-surface text-brand-on-surface-variant hover:text-brand-on-surface border border-brand-outline"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>10인 에이전트별 50대 전수 검사 문제점 리스트</span>
            </button>
          </div>
          <div className="text-xs font-mono text-emerald-400 font-semibold">
            전수 검사 50건 → 20대 고도화 기능 100% 반영됨
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === "improvements" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {TWENTY_IMPROVEMENTS.map((imp) => (
                <div
                  key={imp.no}
                  className="p-4 rounded-xl bg-brand-surface-low border border-brand-outline flex flex-col justify-between gap-2 hover:border-brand-primary/50 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-xs font-mono font-bold text-brand-primary">
                        개선 #{String(imp.no).padStart(2, "0")} · {imp.category}
                      </span>
                      <span className="text-[11px] font-mono text-emerald-400 flex items-center gap-1">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        적용 완료 (문제 #{imp.resolvedIssueNumbers.join(", #")} 해결)
                      </span>
                    </div>
                    <h3 className="text-xs font-bold text-brand-on-surface mb-1">
                      {imp.title}
                    </h3>
                    <p className="text-xs text-brand-on-surface-variant leading-relaxed">
                      {imp.description}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-5">
              {TEN_AGENT_ISSUES.map((group) => (
                <div
                  key={group.agentId}
                  className="border border-brand-outline rounded-xl overflow-hidden bg-brand-surface-low"
                >
                  <div className="px-4 py-2.5 bg-brand-surface-high border-b border-brand-outline flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-brand-primary">
                        [{group.agentId}]
                      </span>
                      <span className="text-xs font-bold text-brand-on-surface">
                        {group.agentName}
                      </span>
                    </div>
                    <span className="text-[11px] text-brand-on-surface-variant">
                      {group.role}
                    </span>
                  </div>
                  <div className="divide-y divide-brand-outline">
                    {group.issues.map((iss) => (
                      <div
                        key={iss.no}
                        className="px-4 py-2.5 flex items-start justify-between gap-4 text-xs"
                      >
                        <div className="flex items-start gap-2.5">
                          <span className="font-mono font-bold text-amber-400 shrink-0">
                            #{String(iss.no).padStart(2, "0")}
                          </span>
                          <div>
                            <div className="font-bold text-brand-on-surface">
                              {iss.title}
                            </div>
                            <div className="text-brand-on-surface-variant mt-0.5">
                              {iss.detail}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-emerald-400">
                          → 개선안 #{iss.linkedImprovementNo} 반영
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-brand-surface-low border-t border-brand-outline flex items-center justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 bg-brand-primary text-white rounded-lg text-xs font-semibold hover:bg-brand-primary-container transition-colors cursor-pointer"
          >
            확인 및 닫기
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
