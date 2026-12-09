/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type ShapeType = 'note' | 'rect' | 'circle' | 'arrow' | 'cloud' | 'text' | 'dimension';

export type CalibrationMode = '2-point' | '3-point' | '4-point';

export interface GALayout {
  id: string; // 'all' | 'layout-outfitting' | 'layout-hull' | 'layout-machinery' | 'layout-electric' | 'layout-owner-class' | custom id
  name: string; // e.g., '선장 (Outfitting) LAYOUT', '선체 (Hull Structure) LAYOUT'
  description?: string;
  departments?: string[]; // 매칭할 부서/분야 키워드 (e.g. ['선장', '의장', '선체의장', 'Outfitting'])
  color?: string; // 레이아웃 테마 색상 배지
  isDefault?: boolean;
  createdAt?: string;
}

export const DEFAULT_GA_LAYOUTS: GALayout[] = [
  {
    id: 'all',
    name: '전체 레이아웃 (ALL)',
    description: '모든 분야별 도면 마크업 및 검토 노트를 통합 표시합니다.',
    departments: [],
    color: '#3b82f6',
    isDefault: true,
  },
  {
    id: 'layout-outfitting',
    name: '선장 (Outfitting) LAYOUT',
    description: '선체의장, 선장, 거주구, 계류/양묘, 하역 설비 등 선장 담당 작업 내용만 표시',
    departments: ['선장', '의장', '선체의장', 'Outfitting', '선장설계', '의장설계'],
    color: '#8b5cf6',
    isDefault: true,
  },
  {
    id: 'layout-hull',
    name: '선체 (Hull Structure) LAYOUT',
    description: '선체 구조, 카고탱크, 격벽, 외판 및 강재 구조 관련 내용 표시',
    departments: ['선체', '구조', '선체설계', 'Hull', 'Structure', '기본설계'],
    color: '#38bdf8',
    isDefault: true,
  },
  {
    id: 'layout-machinery',
    name: '기관 (Machinery) LAYOUT',
    description: '기관실 주기관/보조기기, FGSS, 배관, 펌프 및 공조 관련 내용 표시',
    departments: ['기관', '기장', '기관설계', 'Machinery', 'Piping', '배관'],
    color: '#10b981',
    isDefault: true,
  },
  {
    id: 'layout-electric',
    name: '전기 (Electrical) LAYOUT',
    description: '배전반, 발전기, 항해통신, 제어 계장, 전장 케이블 관련 내용 표시',
    departments: ['전기', '전장', '전기설계', 'Electrical', 'Instrumentation', '계장'],
    color: '#f59e0b',
    isDefault: true,
  },
  {
    id: 'layout-owner-class',
    name: '선주/선급 (Owner/Class) LAYOUT',
    description: '선주사(Owner) 및 선급(DNV/LR/ABS/KR) 검토 의견 및 승인 사항 표시',
    departments: ['선주', '선급', 'Class', 'Owner', '감리', '검사'],
    color: '#ec4899',
    isDefault: true,
  },
];

export function isAnnotationInLayout(
  anno: GAAnnotation,
  activeLayoutId: string | undefined,
  layouts: GALayout[] = DEFAULT_GA_LAYOUTS
): boolean {
  if (!activeLayoutId || activeLayoutId === 'all') return true;

  // 1. Direct layoutId match
  if (anno.layoutId === activeLayoutId) return true;

  const currentLayout = layouts.find((l) => l.id === activeLayoutId);
  if (!currentLayout) return true;

  // 2. Direct category match against layout id or departments
  if (anno.category) {
    const catLower = anno.category.toLowerCase().trim();
    if (
      currentLayout.name.toLowerCase().includes(catLower) ||
      catLower.includes(currentLayout.id.replace('layout-', ''))
    ) {
      return true;
    }
    if (
      currentLayout.departments?.some(
        (dept) =>
          catLower.includes(dept.toLowerCase()) ||
          dept.toLowerCase().includes(catLower)
      )
    ) {
      return true;
    }
  }

  // 3. Department match from noteData author
  const dept = anno.noteData?.author?.department;
  if (dept && currentLayout.departments && currentLayout.departments.length > 0) {
    const deptLower = dept.toLowerCase().trim();
    if (
      currentLayout.departments.some(
        (d) =>
          deptLower.includes(d.toLowerCase()) ||
          d.toLowerCase().includes(deptLower)
      )
    ) {
      return true;
    }
  }

  return false;
}

export interface ReferencePoint {
  imgX: number;
  imgY: number;
  worldX: number;
  worldY: number;
  label: string;
}

export interface GACalibration {
  isCalibrated: boolean;
  mode?: CalibrationMode;
  pt1: ReferencePoint; // 기준점 1 (원점 / A.P. & Baseline)
  pt2: ReferencePoint; // 기준점 2 (가로축 / F.P. & Baseline)
  pt3?: ReferencePoint; // 기준점 3 (세로 높이축 / A.P. & Upper Deck)
  pt4?: ReferencePoint; // 기준점 4 (세로 보조 / F.P. & Upper Deck)
  scaleX?: number; // 가로축 배율 (px/mm)
  scaleY?: number; // 세로 높이축 배율 (px/mm)
}

export interface GALineEnhancement {
  enabled: boolean;
  darkness: number; // 0 ~ 100 (검은선 진하기/농도 조절 %)
  thickness: number; // 0 ~ 3 (가는 선 굵기 보강 단계: 0=원본, 1=세선 보강, 2=보통 굵게, 3=매우 굵게)
  sharpness?: number; // 0 ~ 3 (저해상도 PNG 도면 초해상도 선명화/샤프닝 단계: 0=원본, 1=표준 선명화, 2=고선명 엣지, 3=초고선명 CAD 복원)
  lineColor: string; // 선 색상 (기본 '#000000' 순수 블랙)
  bgMode: 'white' | 'dark-cad' | 'auto'; // 'white': 흰색 배경+검은선 원본, 'dark-cad': 다크 반전, 'auto': 앱 테마 연동
}

export interface GASheet {
  id: string; // 'sheet-1' | 'sheet-2' | custom id
  title: string;
  imageUrl: string; // 무손실 원본 이미지 (15MB+ 초고화질, 줌인 및 돋보기, 저장용)
  previewUrl?: string; // GPU 안전 고속 뷰포트 레이어 (최대 4096px, 0초 즉시 조망용)
  sharedDataUrl?: string; // 다중 사용자 공유 폴더/세션 간 도면 동기화 보장용 압축 Data URL
  fileName: string;
  filePath?: string; // 파일 시스템 또는 서버 상의 실제 저장 디렉터리 경로 (예: data/drawings/xxx.png)
  fileSize?: number; // 파일 크기(Bytes)
  width: number; // 원본 실제 정밀 가로 픽셀
  height: number; // 원본 실제 정밀 세로 픽셀
  uploadedAt: string;
  uploadedBy: {
    id: string;
    name: string;
    department?: string;
  };
  calibration: GACalibration;
  lineEnhancement?: GALineEnhancement;
}

export interface GAAnnotation {
  id: string;
  sheetId: string;
  type: ShapeType;
  layoutId?: string; // 소속 LAYOUT ID (예: 'layout-outfitting')
  category?: string; // 소속 분야/카테고리 (예: '선장', '선체', '기관', '전기', '선주/선급')
  // 월드 절대좌표계 기준 (mm 또는 Frame 단위, 혹은 정규화된 캘리브레이션 공간)
  worldCoord: {
    x: number;
    y: number;
    width?: number;
    height?: number;
    points?: { x: number; y: number }[]; // 화살표, 구름선
  };
  style: {
    strokeColor: string;
    strokeWidth: number;
    fillColor?: string;
    opacity?: number;
    fontSize?: number;
  };
  textLabel?: string;
  dimensionData?: {
    measuredLengthMm: number;
    customLabel?: string;
    showUnit?: boolean;
  };
  noteData?: {
    title: string;
    content: string;
    status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED';
    priority: 'HIGH' | 'MEDIUM' | 'LOW';
    author: {
      id: string;
      name: string;
      department: string;
    };
    createdAt: string;
    updatedAt: string;
    lastEditedBy?: {
      id: string;
      name: string;
      department: string;
    };
  };
}

export interface GADataStore {
  version: number;
  updatedAt?: string; // 마지막 사용자 편집 시각 (ISO 문자열)
  activeSheetId: string;
  activeLayoutId?: string; // 현재 활성화된 LAYOUT ID (기본: 'all')
  layouts?: GALayout[]; // 등록된 LAYOUT 목록
  sheets: GASheet[];
  annotations: GAAnnotation[];
}
