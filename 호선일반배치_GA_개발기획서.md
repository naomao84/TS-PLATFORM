# [기획서] 호선일반배치(G/A) 도면 검토 탭 개발 계획서

---

## Ⅰ. 기획 검토를 위한 사전 질문 및 의사결정 사항 (Clarification Points)

본 기능을 완성도 높고 실무에 최적화된 형태로 구현하기 위해 정의된 주요 기획 질문 및 의사결정 포인트입니다.

### Q1. 도면 기준 원점(절대좌표) 및 캘리브레이션(보정) 인터랙션
* **배경**: 조선 G/A(General Arrangement) 도면은 리비전(Rev.) 업데이트 시 스캔 여백, 해상도(DPI), 절단 영역, 스케일이 달라질 수 있습니다.
* **질문**: 도면 교체 시 절대좌표를 정렬하기 위한 캘리브레이션 UI 방식을 어떻게 구성할 것인가?
  * **Option A (2-Point Alignment - 권장)**: 도면 상의 불변 기준점 2곳(예: Fr.0 / A.P. 교차점과 F.P. 교차점, 또는 기준 프레임 눈금 2개)을 클릭하여 월드 기준 좌표계(World Coordinate System)를 정렬하는 방식. 회전/스케일/이동 편차를 수학적으로 완벽히 보정 가능.
  * **Option B (1-Point Origin + Scale 입력)**: 기준 원점 1개(예: A.P. & BL 교차점)와 도면 척도(1:100 등)를 입력하는 방식.
  * **Option C (상대 백분율 Bounding Box)**: 이미지의 가로/세로 0~100% 비율을 기준으로 자동 매핑하는 간이 방식 (단, 이미지 크롭 영역이 바뀌면 오차가 발생할 수 있음).

### Q2. 다중 데크(Deck) 및 프로젝트별 도면 관리 구조
* **배경**: 일반배치도(G/A)는 1장이 아니라 선교(Nav. Bridge Deck), 상갑판(Upper Deck), 기관실(Engine Room Flat), 탱크탑(Tank Top) 등 여러 층(Deck/Hold)으로 구성됩니다.
* **질문**: 
  * 단일 도면 1장만 업로드하여 관리할 것인가?
  * 아니면 호선(프로젝트) 하위에 [Deck 1, Deck 2, Deck 3...] 트리/셀렉터를 두고 데크별 도면 및 마크업을 독립 관리할 것인가? (추천: 데크/섹션별 탭 또는 드롭다운 지원)

### Q3. 사용자 정보 기록 및 권한(다중 사용자 오프라인 환경)
* **배경**: 노트 작성 시 로그인 사용자의 정보가 스탬프 형태로 기록됩니다.
* **질문**:
  * 타 사용자가 작성한 노트나 도형을 다른 사용자가 수정/삭제할 수 있는가?
    * (A: 작성자 본인만 수정/삭제 가능, 타인은 읽기 및 댓글/체크만 가능)
    * (B: 모든 작업자가 자유롭게 위치 조정 및 내용 수정 가능)
  * 특정 노트/도형을 편집 중일 때 타 사용자의 동시 수정을 막는 '항목 잠금(Item Lock)' 범위를 어떻게 둘 것인가?

### Q4. 도형 및 마크업 도구의 세부 사양
* **배경**: 도면 검토 시 다양한 시각적 지시선 및 강조 표시가 필요합니다.
* **질문**:
  * 지원할 기본 도형: 직사각형(Rect), 원/타원(Circle), 화살표/선(Line/Arrow), 구름선(Revision Cloud), 텍스트 박스(Text)?
  * 색상/두께/투명도 변경 팔레트 지원 여부?

### Q5. 산출물 출력 및 내보내기 (Export)
* **질문**: 도면 검토 후 마크업이 합성된 이미지(PNG/PDF) 저장 기능 및 검토 노트 목록을 엑셀(XLSX)/CSV로 추출하는 기능의 필요 여부?

---

## Ⅱ. 기획서 개요

* **탭 명칭**: 호선일반배치(G/A) (General Arrangement)
* **메인 타겟**: 조선/해양 설계 엔지니어, 영업설계 담당자, 프로젝트 PM
* **핵심 목적**:
  1. 호선 일반배치도(G/A) 도면 이미지를 불러와 고성능 캔버스에서 확대/축소/이동(Pan/Zoom)하며 상세 검토.
  2. 도면 위에 **사용자 식별 정보(작성자, 부서, 타임스탬프)가 자동 각인되는 스마트 노트** 부착.
  3. 사각, 원, 화살표, 구름선 등 **크기 조절·이동·삭제가 가능한 벡터 도형 마크업** 생성.
  4. **절대좌표계(World Reference System) 기반 매핑 엔진**을 적용하여, 설계 변경으로 도면 이미지가 신규 리비전(Rev.1, Rev.2...)으로 교체되더라도 기존에 작업한 노트와 도형이 정위치에 그대로 유지·재활용되도록 보장.

---

## Ⅲ. 핵심 메커니즘: 절대좌표계 앵커링(Anchoring) 엔진

### 1. 절대좌표계 도입 배경 및 원리
* 일반적인 웹 캔버스는 이미지의 `(x, y)` 픽셀 좌표를 직접 사용합니다.
* 하지만 도면이 개정될 경우(예: 여백 추가, 고해상도 재스캔, CAD 내보내기 여백 변경), 픽셀 좌표가 어긋나 기존 주석들이 엉뚱한 구역(예: 화물창에 있던 노트가 거주구로 이동)에 표시되는 문제가 발생합니다.
* 따라서 본 시스템은 **도면 이미지의 픽셀 좌표와 분리된 '선박 절대 기준 좌표계(Ship Absolute World Space)'**를 정의합니다.

```
[ 선박 절대좌표계 (World Coordinate: mm 또는 Frame 기준) ]
               ▲ Z (Height / Waterline)
               │
    Fr.0 (AP)  │                                Fr.120 (FP)
       ┌───────┼────────────────────────────────────┐
       │       │ 📌 Note A (X: 25.4m, Z: 8.2m)       │
 ──────┴───────┼────────────────────────────────────┴─────► X (Length / Frame)
             Base Line (BL)
```

### 2. 2-Point Reference 캘리브레이션 (도면 교체 시 위치 보정)
* 사용자가 새 도면 이미지를 업로드할 때, 기준이 되는 2개 포인트(예: `Ref Point 1: A.P./Fr.0`, `Ref Point 2: F.P./Fr.End`)의 이미지 상 위치를 클릭합니다.
* 시스템은 두 기준점의 위치 벡터와 스케일을 계산하여 아핀 변환 행렬(Affine Transform Matrix)을 구성합니다.
* **결과**: 도면 해상도나 여백이 달라져도, 모든 노트와 도형은 `World Coordinates → Image Matrix` 역변환을 통해 정확한 선체 구조 위치에 100% 일치하여 재배치됩니다.

---

## Ⅳ. 주요 기능 요구 명세 (Functional Specifications)

### 1. 캔버스 뷰어 & 조작 엔진
* **무한 캔버스 (Infinite Pan & Zoom)**:
  * 마우스 휠 또는 핀치 줌으로 부드러운 확대/축소 (10% ~ 2,000%).
  * 스페이스바 + 마우스 드래그 또는 휠 드래그를 통한 캔버스 이동(Pan).
  * `화면 맞춤(Fit to Screen)`, `100% 원본 크기`, `선택 영역 확대` 퀵 컨트롤 바 제공.
  * 우측 하단 미니맵(Navigator)을 통해 현재 보고 있는 시야각(Viewport) 표시.

### 2. 스마트 노트(Note & Issue) 기능
* **위치 고정**: 도면 확대/축소/이동 시에도 해당 위치에 밀착되어 픽셀 번짐 없이 고정.
* **사용자 메타데이터 자동 바인딩**:
  * 사용자가 도면을 클릭하여 노트를 생성하는 즉시 `작성자(이름/ID)`, `작성 부서`, `생성 일시(YYYY-MM-DD HH:mm:ss)`가 불변 스탬프(Imprint)로 헤더에 각인.
* **표시 모드**:
  * **핀 모드(Pin Marker)**: 평상시에는 콤팩트한 번호/아이콘 핀으로 표시, 마우스 호버 시 요약 툴팁, 클릭 시 상세 편집 카드 오픈.
  * **포스트잇 모드(Sticky Note)**: 도면 상에 노트를 펼친 상태로 배치.
* **상태 관리**: `검토 요청(OPEN)`, `조치 중(IN_PROGRESS)`, `해결 완료(RESOLVED)` 상태 뱃지 제공.

### 3. 인터랙티브 벡터 도형(Annotation Shapes)
* **지원 도형**:
  * **직사각형 (Rectangle)**: 구역 지정, 면적 강조.
  * **원/타원 (Circle/Ellipse)**: 특정 장비 및 간섭 부위 집중 표시.
  * **화살표/지시선 (Arrow/Line)**: 노트와 대상 위치를 연결하는 지시선.
  * **구름선 (Revision Cloud)**: 도면 개정 변경 구역 표시(조선/CAD 표준 스타일).
  * **텍스트 (Text Label)**: 도면 상 직접 텍스트 기입.
* **인터랙션(Transform)**:
  * 바운딩 박스(Bounding Box) 핸들을 드래그하여 가로/세로 확대, 축소, 이동, 회전.
  * `Delete` 키 또는 삭제 버튼을 통한 직관적인 제거.
  * 선 색상(Color), 선 굵기(Stroke Width), 채우기 투명도(Fill Opacity) 퀵 툴바.

### 4. 도면 리비전 관리 & 이력 (Revision Tracker)
* 도면 교체 시 기존 도면을 덮어쓰지 않고 `Rev.0`, `Rev.1`, `Rev.2` 형태로 이력 저장.
* **리비전 비교(Overlay Diff) 모드**: 이전 버전 도면과 신규 도면을 투명도(Alpha Blend)를 주어 겹쳐보거나 슬라이더로 비교하여 선체/배치 변경점 즉각 파악.

---

## Ⅴ. 시스템 아키텍처 및 구현 가이드 (프론트엔드 / 백엔드 분리)

### 1. [프론트엔드 수정 가이드] (React + TypeScript)
* **위치**: `src/components/ga/` 디렉터리 신설
  * `GADashboard.tsx`: G/A 탭의 메인 컨테이너 (도구 상자, 도면 관리자, 뷰포트 통합).
  * `GACanvas.tsx`: Canvas 2D 또는 SVG 기반의 Pan/Zoom 고성능 렌더러.
  * `AnnotationLayer.tsx`: 절대좌표 기반 노트 및 도형의 렌더링/드래그/리사이즈 레이어.
  * `CalibrationModal.tsx`: 새 도면 교체 시 기준점 2곳을 클릭하여 정렬하는 마법사.
  * `NoteDetailModal.tsx`: 노트 내용 작성, 댓글, 상태 변경 모달.
* **상태 관리**:
  * `currentProject`, `currentDrawing`, `annotations[]`, `zoom`, `panOffset`, `activeTool`.
* **좌표 변환 파이프라인**:
  ```typescript
  // 1. 스크린 마우스 클릭 좌표 -> 2. 도면 이미지 좌표 -> 3. 선박 절대좌표 변환
  const screenToWorld = (screenX: number, screenY: number, transform: ViewportTransform, calib: CalibrationData) => {
    const imgX = (screenX - transform.panX) / transform.scale;
    const imgY = (screenY - transform.panY) / transform.scale;
    return applyInverseCalibration(imgX, imgY, calib);
  };
  ```

### 2. [백엔드 수정 가이드] (Tauri / Rust)
* **위치**: `src-tauri/src/main.rs`
* **역할 및 API (`#[tauri::command]` 등록)**:
  1. `save_ga_drawing(project_id: String, deck_id: String, file_name: String, file_bytes: Vec<u8>) -> Result<DrawingInfo, String>`
     * 이미지를 네트워크 공유 폴더/로컬 저장소 `data/drawings/{project_id}/`에 저장.
  2. `load_ga_data(project_id: String) -> Result<GAProjectData, String>`
     * 도면 메타데이터, 리비전 이력, 캘리브레이션 정보, 노트 및 도형 JSON 읽기.
  3. `save_ga_annotations(project_id: String, annotations: Vec<Annotation>, version: u64) -> Result<u64, String>`
     * Optimistic Lock 검증(버전 일치 확인 후 저장). 버전 불일치 시 `VERSION_CONFLICT` 반환.
  4. `acquire_ga_annotation_lock(project_id: String, annotation_id: String, user_id: String) -> Result<bool, String>`
     * 특정 노트를 편집할 때 다른 사용자의 편집을 방지하는 `locks/ga_{project}_{annotation_id}.lock` 파일 생성.
  5. `release_ga_annotation_lock(project_id: String, annotation_id: String) -> Result<(), String>`

---

## Ⅵ. 데이터 모델 설계 (JSON Schema)

```typescript
// 호선 G/A 도면 및 주석 전체 스키마
export interface GAProjectData {
  projectId: string;          // 예: "H1001"
  version: number;            // Optimistic Locking용 버전 타임스탬프
  currentDeckId: string;      // 현재 활성화된 데크 ID
  decks: GADeck[];            // 데크/구역 목록
}

export interface GADeck {
  id: string;                 // 예: "upper_deck"
  name: string;               // 예: "Upper Deck Plan"
  revisions: GADrawingRevision[];
  activeRevisionId: string;
}

export interface GADrawingRevision {
  id: string;                 // 예: "rev_0", "rev_1"
  versionLabel: string;       // "Rev.0 (Initial)", "Rev.1 (Yard Modified)"
  imagePath: string;          // 저장된 로컬/상대 파일 경로
  imageWidth: number;
  imageHeight: number;
  uploadedBy: {
    id: string;
    name: string;
  };
  uploadedAt: string;         // ISO-8601
  calibration: GACalibration; // 절대좌표 캘리브레이션 정보
  annotations: GAAnnotation[];// 이 데크에 연결된 노트 및 도형 목록
}

export interface GACalibration {
  isCalibrated: boolean;
  refPointA: {
    label: string;            // 예: "A.P. / Frame 0"
    pixelX: number;
    pixelY: number;
    worldX: number;           // 절대선체 X (mm)
    worldY: number;           // 절대선체 Y/Z (mm)
  };
  refPointB: {
    label: string;            // 예: "F.P. / Frame 120"
    pixelX: number;
    pixelY: number;
    worldX: number;
    worldY: number;
  };
}

export type ShapeType = 'rect' | 'circle' | 'arrow' | 'cloud' | 'text';

export interface GAAnnotation {
  id: string;                 // 고유 ID (UUID)
  type: 'note' | 'shape';
  worldCoord: {               // 절대좌표계 상의 기준 위치
    x: number;
    y: number;
    width?: number;           // 도형용 가로 크기
    height?: number;          // 도형용 세로 크기
    points?: { x: number; y: number }[]; // 라인/구름선 좌표군
  };
  style?: {
    strokeColor: string;
    strokeWidth: number;
    fillColor?: string;
    opacity?: number;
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
  };
  lockedBy?: {                // 동시 편집 제어
    userId: string;
    userName: string;
    lockedAt: string;
  };
}
```

---

## Ⅶ. 다중 사용자 오프라인 편집 안전 요소 (필수 준수)

1. **셀/항목 단위 잠금 (Item Locking)**:
   * 사용자가 특정 마크업(노트 또는 도형)을 더블클릭하여 편집 모드로 진입하면 백엔드에 Lock을 요청하여 `locks/ga_{id}.lock`을 기록.
   * 타 사용자의 화면에서는 해당 항목 테두리에 '편집 중: [홍길동]' 뱃지가 표시되며 드래그/삭제가 비활성화됨.
2. **버전 충돌 제어 (Optimistic Lock & Conflict Resolution)**:
   * 도면 주석 저장 시 현재 로컬의 `version` 값을 동봉 전송.
   * 다른 사용자가 먼저 저장하여 백엔드 파일의 수정 시간이 갱신된 경우 `VERSION_CONFLICT` 발생.
   * `ConflictModal`을 띄워 [다른 사용자 변경사항 병합] 또는 [내 작업 우선 저장]을 선택하도록 분기.

---

## Ⅷ. 단계별 개발 로드맵

| 단계 | 작업 영역 | 주요 구현 내용 |
| :--- | :--- | :--- |
| **1단계** | Tauri 백엔드 | 도면 이미지 로컬 저장소 I/O, `ga_data.json` CRUD 및 Lock 커맨드 추가 |
| **2단계** | 캔버스 코어 | `GACanvas.tsx`: Pan & Zoom, 그리드, 2-Point 캘리브레이션 모듈 구현 |
| **3단계** | 마크업 레이어 | 벡터 도형(사각, 원, 화살표, 클라우드) 그리기, 크기 조정, 이동, 삭제 핸들러 |
| **4단계** | 스마트 노트 | 사용자 정보 자동 스탬프, Pin/Sticky 전환, 상태(Open/Resolved) 토글 |
| **5단계** | 리비전 재활용 | 신규 도면 업로드 시 2점 정렬 마법사 실행 및 기존 노트 자동 위치 보정 검증 |
| **6단계** | 통합 및 검증 | `App.tsx` 사이드바 및 탭 등록, 다중 사용자 동시 접근 충돌 테스트 |
