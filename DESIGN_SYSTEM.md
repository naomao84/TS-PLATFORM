# DESIGN_SYSTEM.md — 단일 디자인 시스템 기준서 (SSOT)

> **적용 대상**: 오프라인 Tauri(Rust) + React(TypeScript) 요구조건·선가·벌크재·G/A·PDF 통합 플랫폼  
> **근거 파일**: `src/styles/tokens.css`, `src/shared/ui/*`, `scripts/audit-design-tokens.mjs`  
> **통합·대체된 구 문서**: `1_design_guidelines.md`, `디자인_가이드라인.md`, `design_plan.md`, `9. 앱크기제어 프롬프트.md`, `ai_gui고도화계획서.md`, `진행률_GUI_개선계획.md`, `graphic.md`, `글자편집.md`  
> *(이 문서와 충돌하는 구 문서의 규칙 — 다중 네온 원색 버튼, 레거시 다크 하드코딩, `legacy-light-overrides.css` 강제 반전, 임의 픽셀 폰트 `text-[10px]` 등 — 은 모두 폐기되었습니다.)*

---

## 1. 60-30-10 컬러 아키텍처 및 정식 CSS 토큰

이 플랫폼은 **W3C DTCG 3-Tier OKLCH 토큰 시스템**(`src/styles/tokens.css`)을 따르며, Tailwind CSS v4 `@theme inline`에서 `--color-*: initial;`을 활성화하여 기본 원색·무채색 팔레트(`slate-*`, `indigo-*`, `emerald-*`, `white`, `black` 등) 사용을 원천 차단합니다.

- **60% Base Surface**: `canvas` → `surface` → `subtle` 3단계 무채색 위계
- **30% Foreground & Border**: `fg-primary` / `fg-secondary` / `fg-muted` 3단계 텍스트와 `border-default` / `border-strong` 2단계 경계선 (다크 모드 `--fg-muted`는 `#0f172a` 대비 WCAG 2.2 AA ≥ 5.0:1 충족)
- **10% Single Brand Accent & Status**: 단일 브랜드 강조색(`accent`)과 3단계 의미 상태색(`success`, `warning`, `danger`), 그리고 UI 크롬과 완전히 격리된 색각 안전(Okabe-Ito) 차트 팔레트(`chart-1`~`chart-6`)

### 정식 대표 CSS 토큰 및 Tailwind 유틸리티 매핑

| 역할 | 정식 CSS 변수 (`tokens.css`) | Tailwind v4 유틸리티 (`@theme inline`) | 용도 및 대비 원칙 |
|---|---|---|---|
| **Canvas (배경 바닥)** | `--surface-canvas` | `bg-canvas` / `bg-[var(--surface-canvas)]` | 앱 전체 배경, 모달 내부 스크롤 캔버스 |
| **Default Surface (카드/패널)** | `--surface-default` | `bg-surface` / `bg-[var(--surface-default)]` | 카드, 테이블 본체, 드로어/모달 컨테이너 |
| **Subtle Surface (보조 면)** | `--surface-subtle` | `bg-subtle` / `bg-[var(--surface-subtle)]` | 헤더 바, 푸터 바, 호버/비활성 영역 |
| **Primary Text** | `--fg-primary` | `text-fg-primary` / `text-[var(--fg-primary)]` | 제목, 본문, 핵심 수치 |
| **Secondary Text** | `--fg-secondary` | `text-fg-secondary` / `text-[var(--fg-secondary)]` | 보조 설명, 테이블 보조 레이블 |
| **Muted Text** | `--fg-muted` | `text-fg-muted` / `text-[var(--fg-muted)]` | 캡션, 메타데이터, 플레이스홀더 |
| **Default Border** | `--border-default` | `border-border-default` / `border-[var(--border-default)]` | 카드·셀·구분선 기본 경계 |
| **Strong Border** | `--border-strong` | `border-border-strong` / `border-[var(--border-strong)]` | 입력창·버튼·강조 경계 |
| **Single Accent** | `--accent`, `--accent-on`, `--accent-hover`, `--accent-soft` | `bg-accent`, `text-accent-on`, `hover:bg-accent-hover`, `bg-accent-soft`, `text-accent` | 화면당 핵심 1개 Primary CTA, 활성 탭/선택 표시 |
| **Status: Success** | `--status-success-fg`, `--status-success-soft-bg`, `--status-success-border` | `text-success`, `bg-success-soft`, `border-success/35` | 완료/PASS/동기화 정상 *(다크 모드에서 `bg-success` 위 `text-accent-on` 금지 — `bg-success-soft text-success` 사용)* |
| **Status: Warning** | `--status-warning-fg`, `--status-warning-soft-bg`, `--status-warning-border` | `text-warning`, `bg-warning-soft`, `border-warning/35` | 대기/주의/충돌 경고 |
| **Status: Danger** | `--status-danger-fg`, `--status-danger-soft-bg`, `--status-danger-border` | `text-danger`, `bg-danger-soft`, `border-danger/35` | 삭제/실패/오류 차단 |
| **Chart Palette (격리)** | `--chart-1` ~ `--chart-6` | `bg-chart-1` ~ `bg-chart-6`, `text-chart-1` ~ `text-chart-6` | Recharts/Canvas 차트 및 다중 시리즈 구분 전용 |
| **표준 키워드** | `--color-transparent`, `--color-current` | `bg-transparent`, `border-transparent`, `text-current` | 투명 배경·경계 및 아이콘 전경 상속 |

### Deprecated 별칭 구분 (신규 코드 작성 금지)
- **`--color-brand-*` (`bg-brand-surface`, `text-brand-on-surface`, `bg-brand-primary` 등)**: 기존 대시보드 호환을 위해 `tokens.css`에 `@deprecated` 단방향 브릿지로 유지 중입니다. **신규 컴포넌트에서는 사용하지 말고** 위 정식 시맨틱 토큰(`surface`, `fg-primary`, `accent` 등)을 사용하십시오.
- **`--sys-*` (`--sys-fg-primary` 등)**: 프리미티브 내부 단방향 참조용 내부 브릿지입니다.
- **절대 금지**:
  - `bg-status-success-soft` 같은 미등록 `*-status-*` 유틸리티명 (정식: `bg-success-soft` 또는 `bg-[var(--status-success-soft-bg)]`)
  - `bg-[var(--surface-subtle)]/50` 같은 `[var(--...)]/opacity` 구문 (Tailwind v4에서 무효 처리됨 → `color-mix(in oklch, ...)` 또는 `bg-accent-soft` 등 전용 토큰 사용)
- **예외 경계 (데이터·내보내기 전용 HEX)**:
  - Canvas 2D / 3D 차트 / PPTX 내보내기에서는 `src/utils/themeColorAdapter.ts`의 `resolveCssVarToHex()`를 통해 OKLCH 토큰을 `#rrggbb`로 동적 변환합니다.
  - ExcelJS 워크북 색상, 사용자 지정 셀 배경/글자 팔레트, G/A 도면 CAD 마크업, PocketPlan 구획 데이터 색상은 UI 크롬이 아닌 **도메인 데이터**로 보존합니다.

---

## 2. 타이포그래피 스케일, 3-Weight 원칙 및 오프라인 폰트

### 2.1 로컬 오프라인 Pretendard Variable 폰트
- 폐쇄망·WebView2 환경에서 외부 CDN 호출을 금지합니다.
- 폰트 파일 배치 경로: **`/public/fonts/PretendardVariable.woff2`** (`tokens.css` `@font-face`에 `local("Pretendard Variable")` 우선 후 `/fonts/PretendardVariable.woff2` 폴백 등록).
- 등폭 수치/코드 폰트: `--sys-font-mono` (`JetBrains Mono`, `Consolas`, `monospace`).

### 2.2 6단계 표준 타이포그래피 스케일
루트 `html { font-size: 13px }` 환경에서도 폰트가 과도하게 축소되지 않도록 `tokens.css` `@theme inline`에 고정 px 스케일을 정의했습니다. **임의 픽셀 클래스(`text-[10px]`, `text-[11px]`, `text-[13px]` 등) 사용을 전면 금지합니다.**

| 단계 | 전용 유틸리티 클래스 | 대응 Tailwind 클래스 | 크기 / 행간 | 기본 두께 | 사용처 |
|---|---|---|---|---|---|
| 1. Page Title | `.type-page-title` | `text-xl` | `18px / 1.35` | `700` (`font-bold`) | 페이지·오버레이 최상단 제목 |
| 2. Section Title | `.type-section-title` | `text-lg` | `15px / 1.4` | `700` (`font-bold`) | 카드·섹션·드로어 헤더 |
| 3. Body | `.type-body` | `text-base` | `14px / 1.5` | `400` (`font-normal`) | 일반 본문, 설명 문단 |
| 4. Grid Cell | `.type-grid-cell` | `text-sm` | `12.5px / 1.44` | `400` (`font-normal`) | 스프레드시트·데이터 테이블 셀 |
| 5. Control | `.type-control` | `text-sm` | `12.5px / 1.4` | `500` (`font-medium`) | 버튼, 입력창, 탭, 필터 컨트롤 |
| 6. Caption | `.type-caption` | `text-xs` | `11px / 1.4` | `500` (`font-medium`) | 배지, 보조 라벨, 메타데이터 |

*(KPI 대형 수치는 `text-2xl` `22px` / `text-3xl` `26px` 표준 스케일만 허용합니다.)*

### 2.3 3-Weight 원칙 · 숫자 정렬 · 장식 금지
- **허용 폰트 두께 (3단계 + `semibold` 제한 허용)**:
  - 정식 3-Weight: **`400` (`font-normal`)**, **`500` (`font-medium`)**, **`700` (`font-bold`)** (기존 폼 라벨 `font-semibold` 호환 유지).
  - **금지 두께**: `font-thin`, `font-extralight`, `font-light`, `font-extrabold`, `font-black` 사용 금지 (`ui:audit` 자동 차단).
- **숫자 정렬 (`.num-cell` / `tabular-nums`)**:
  - 금액, 수량, 비율(%), 환율, 치수(L×B×D), 버전 번호 등 모든 수치 셀과 KPI 카운터에는 `.num-cell` (우측 정렬 + `tabular-nums`) 또는 `tabular-nums`를 반드시 적용합니다.
- **링크 외 밑줄 금지**:
  - 하이퍼링크(`<a>`) 및 명시적 링크 동작 버튼 외 일반 제목·배지·셀 강조 목적으로 `underline` 사용을 금지합니다.
- **밀도(Density) 및 앱 줌 제어**:
  - `[data-density="compact" | "comfortable"]` 토큰(`--density-row-height`: `30px`/`38px`, `--density-control-height`: `32px`/`36px`)과 `useDocumentDensity()` 훅으로 밀도를 일원화합니다.
  - 스프레드시트/헤더 확대·축소는 `--sheet-zoom`, `--header-zoom`, `--spc-font-delta` 런타임 변수를 통해서만 제어합니다.

---

## 3. `src/shared/ui/` 10종 프리미티브 카탈로그 및 Props 계약

모든 신규 화면과 모달은 `import { ... } from "@/shared/ui"` (또는 상대경로 `../shared/ui`)를 우선 사용합니다.

| # | 컴포넌트 | 역할 | 핵심 Props 계약 |
|---|---|---|---|
| 1 | **`Button`** | 표준 액션 버튼 | `variant?: "primary" \| "secondary" \| "ghost" \| "danger"`, `size?: "sm" \| "md" \| "lg"`, `loading?: boolean`, `leftIcon?`, `rightIcon?`, `fullWidth?: boolean` *(인라인 `style` 금지)* |
| 2 | **`Badge`** | 상태·분류 배지 | `tone?: "neutral" \| "accent" \| "success" \| "warning" \| "danger"`, `withDot?: boolean` |
| 3 | **`Input`** | 단일 행 텍스트·숫자 입력 | `density?: "compact" \| "comfortable"`, `leftIcon?`, `rightSlot?`, `error?: boolean`, `containerClassName?` |
| 4 | **`Select`** | 네이티브 드롭다운 선택 | `density?: "compact" \| "comfortable"`, `options?: { value, label, disabled? }[]`, `error?: boolean`, `containerClassName?` |
| 5 | **`Card`** | 1px 보더 플랫 컨테이너 | `padding?: "compact" \| "comfortable" \| "none"`, `subtle?: boolean` |
| 6 | **`PageShell`** | 표준 페이지 뼈대 (48px 헤더 + 40px 툴바) | `sidebar?`, `isSidebarOpen?`, `customHeader?`, `pageTitle?`, `statusPillGroup?`, `primaryActions?`, `toolbarLeft?`, `toolbarRight?`, `showDensityToggle?`, `density?`, `onDensityChange?` |
| 7 | **`DataTableShell`** | 표준 데이터 테이블 래퍼 | `columns?: DataTableColumn<T>[]` (`key`, `header`, `width?`, `align?`, `isNumeric?`, `render?`), `data?`, `rowKey?`, `onRowClick?`, `emptyMessage?`, `density?` |
| 8 | **`ConfirmDialog`** | Tier 2 중앙 확인·단순 입력 모달 | `isOpen`, `title`, `description?`, `confirmLabel?`, `cancelLabel?`, `tone?: "primary" \| "danger"`, `size?: "sm" \| "md" \| "lg"`, `loading?`, `confirmDisabled?`, `hideCancel?`, `footerLeft?`, `onConfirm`, `onCancel`, `children?` |
| 9 | **`SideDrawer`** | Tier 3 우측 슬라이드 드로어 | `isOpen`, `title`, `subtitle?`, `width?: number \| string` *(숫자 지정 시 420~560px 클램프, 문자열 예 `"640px"` 허용)*, `modal?: boolean` *(기본 `true`, `false` 시 배경 시트/도면 동시 조작 허용)*, `footer?`, `onClose` |
| 10 | **`FullWorkspaceOverlay`** | Tier 4 복합 작업·비교·감사 워크스페이스 | `isOpen`, `title`, `badge?`, `headerActions?`, `toolbar?`, `sidebar?` / `leftNavSlot?`, `sidebarWidth?`, `noBodyScroll?: boolean`, `footer?` / `footerSlot?`, `onClose` |

*추가 유틸리티*: `syncDocumentDensity`, `getDocumentDensity`, `useDocumentDensity` (`src/shared/ui/index.ts`).

---

## 4. 4-Tier 모달·드로어 의사결정 기준 및 `z-index` 스택표

모든 모달·드로어는 `createPortal(..., document.body)`로 렌더링하여 `overflow-hidden`·`sticky` 부모에 잘리지 않게 하며, 루트 포털에 `data-ui-v2` 속성을 부여합니다.

### 4.1 4-Tier 선택 기준
- **Tier 1 — Inline Banner / Toast**: 작업 흐름을 끊지 않는 비차단 알림·진행률·오류 피드백.
- **Tier 2 — `ConfirmDialog` (`sm: 400px` / `md: 540px` / `lg: 760px`)**: 삭제·초기화·충돌 병합 확인, 붙여넣기 미리보기, 드로어 위에서 열리는 2차 서브 팝업(예: `ShipInflationIndexModal`).
- **Tier 3 — `SideDrawer` (`420~680px`, `modal={true | false}`)**: 행/열 상세 편집, 필터, 수식/지표 설정, G/A 레이아웃 관리. 배경 스프레드시트·도면을 보면서 조작해야 할 때는 반드시 `modal={false}` 사용.
- **Tier 4 — `FullWorkspaceOverlay`**: 다중 패널 비교·감사·동기화·키워드 추출·서버 저장 진단·도면 캘리브레이션 등 넓은 작업 면적이 필요한 복합 작업.

### 4.2 푸터 액션 배치 규칙
- 좌측: 보조 정보 문구 또는 파괴적/일괄 보조 버튼(`ghost` / `secondary` / `danger`)
- 우측: `[취소/닫기 (ghost)]` → `[보조 저장 (secondary)]` → **`[핵심 실행 버튼 1개 (primary)]`**

### 4.3 `z-index` 레이어 스택표

| 레이어 | `z-index` | 대상 컴포넌트 / 용도 |
|---|---|---|
| Base & Sticky Header | `z-10` ~ `z-40` | 스프레드시트 고정 헤더/열, 대시보드 툴바 |
| Context Menu / Popover | `z-[120]` ~ `z-[200]` | 셀 컨텍스트 메뉴, 드롭다운, 자동복구 오버레이 |
| **Tier 3 (`SideDrawer`)** | **`z-[9980]`** | 우측 설정·상세·필터 드로어 (`modal={true/false}`) |
| **Tier 4 (`FullWorkspaceOverlay`)** | **`z-[9990]`** | 전체 작업 오버레이 (감사, 동기화, 진단, 캘리브레이션) |
| **Tier 2 (`ConfirmDialog`)** | **`z-[9995]`** | 확인 다이얼로그 및 드로어/오버레이 상단 2차 서브 모달 |
| **Tier 1 (Toast / Banner)** | **`z-[9998]`** | 최상단 전역 토스트·긴급 상태 배너 |

---

## 5. 자동 거버넌스(`npm run ui:audit`) 및 10항목 UI PR 체크리스트

### 5.1 오프라인 0-의존성 자동 감사 실행법
```bash
npm run ui:audit   # 디자인 토큰·타이포·HEX 7대 규칙 검사 (위반 시 Exit Code 1)
npm run lint       # TypeScript 정적 타입 검사 (tsc --noEmit)
npm run build      # 3개 엔트리포인트(index, pdf, hulloutf) + 서버 번들 검증
```
- **검사 대상**: `src/**/*.{ts,tsx,css}` (`src/styles/tokens.css` 제외) + 루트 HTML 3종(`index.html`, `hulloutf.html`, `pdf.html`).
- **차단 규칙 7종**:
  1. `R1_DEFAULT_TW_PALETTE`: Tailwind 기본 유채·무채(`slate/zinc/gray/neutral/stone`)·`white`/`black` 클래스
  2. `R2_ARBITRARY_PX_TEXT`: 임의 픽셀 타이포(`text-[...px]`)
  3. `R3_FORBIDDEN_WEIGHT`: 금지 폰트 두께(`font-thin`/`extralight`/`light`/`extrabold`/`black`)
  4. `R4_VAR_SLASH_OPACITY`: 비유효 `[var(--...)]/opacity` 구문
  5. `R5_UNREGISTERED_CLASS`: 미등록 `*-status-*` 및 미등록 `brand-*` 클래스
  6. `R6_UNDEFINED_CSS_VAR`: `tokens.css`에 정의되지 않은 `var(--...)` 참조
  7. `R7_UI_CHROME_HEX`: 허용 목록 외 신규 UI 크롬 인라인 `#HEX` 하드코딩 *(불가피한 데이터/캔버스 HEX 한 줄 예외가 필요할 때만 해당 줄에 `// ui-audit-allow-hex` 또는 직전 줄에 `// ui-audit-allow-hex-next-line` 주석 가드 명시)*

### 5.2 신규 화면 / AI 프롬프트 작업용 10항목 UI PR 체크리스트
신규 기능 개발 또는 AI 코드 생성 요청 시 아래 10개 항목을 그대로 복사해 검수 기준으로 사용하십시오.

- [ ] **1. 시맨틱 컬러 토큰**: Tailwind 기본 팔레트(`slate-*`, `indigo-*`, `emerald-*`, `white`, `black` 등)와 레거시 `brand-*` 신규 사용 없이 정식 시맨틱 토큰(`canvas`/`surface`/`subtle`/`fg-*`/`border-*`/`accent`/`success`/`warning`/`danger`)만 사용했는가?
- [ ] **2. Light / Dark 양모드 WCAG AA 대비**: 라이트·다크 모드 양쪽에서 텍스트 대비가 4.5:1 이상이며, 다크 모드에서 `bg-success` 위에 순백(`text-accent-on`) 텍스트를 올리지 않고 `bg-success-soft text-success`를 사용했는가?
- [ ] **3. 6단계 타이포 & 3-Weight 준수**: `text-[10px]` 등 임의 픽셀 클래스와 금지 두께(`font-light`/`font-extrabold`/`font-black`) 없이 표준 스케일(`text-xs`~`text-3xl` 또는 `.type-*`)과 `400/500/700` 두께만 사용했는가?
- [ ] **4. 수치 정렬**: 금액·수량·비율·치수·버전 번호에 `.num-cell` 또는 `tabular-nums`를 적용했는가?
- [ ] **5. 공통 프리미티브 우선**: 버튼·배지·입력창·셀렉트·카드·테이블·모달을 `src/shared/ui/` 10종 프리미티브로 조립했는가?
- [ ] **6. 4-Tier 모달 & 포털 스택**: `ConfirmDialog` / `SideDrawer` / `FullWorkspaceOverlay` 중 용도에 맞는 Tier를 선택하고 `createPortal` 및 표준 `z-index` 계층을 준수했는가?
- [ ] **7. 단일 Primary CTA & 푸터 정렬**: 모달·툴바당 핵심 `primary` 버튼을 1개로 제한하고 우측 정렬 규칙(`[ghost] [secondary] [primary]`)을 지켰는가?
- [ ] **8. Canvas/Export 색상 경계**: 차트·PPTX 색상은 `resolveCssVarToHex()`로 테마 연동하고, 도메인 데이터 HEX가 필요한 경우 UI 크롬과 분리했는가?
- [ ] **9. 오프라인·다중 사용자 안전성 유지**: 외부 폰트/CDN 호출이 없으며 Tauri 셀 잠금(`locks/`)·버전 충돌(`VERSION_CONFLICT`) 로직을 훼손하지 않았는가?
- [ ] **10. 자동 검증 3종 통과**: `npm run ui:audit` (0 위반), `npm run lint` (`tsc --noEmit` 0 에러), `npm run build` (3개 엔트리포인트 성공)를 모두 통과했는가?
