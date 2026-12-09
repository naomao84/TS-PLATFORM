# 1. Design Guidelines: Typography & Dual-Theme (Dark/Light) Color System

본 문서는 **전문 타이포그래피 디자인 Agent**와 **라이트 모드 & 컬러 대비 전문 Agent**의 진단 결과를 바탕으로 수립된 공식 디자인·타이포그래피·컬러 가이드라인입니다. 향후 추가 화면/모달/테이블 개발 시 모든 컴포넌트는 본 가이드라인을 반드시 준수해야 합니다.

---

## 1. 타이포그래피 진단 및 5단계 표준 폰트 스케일 (Typography System)

### 1.1 기존 앱의 타이포그래피 문제점 진단
1. **루트(`html`) 폰트 축소로 인한 연쇄 왜곡**:
   - 기존 `html, body { font-size: 13px; }` 설정으로 인해 `rem` 단위를 사용하는 Tailwind 기본 타이포그래피 클래스(`text-xs`, `text-sm`)가 비정상적으로 축소되어 렌더링되었습니다 (`text-xs` = `9.75px`, `text-sm` = `11.375px`).
2. **17종 이상의 파편화된 임의 픽셀 폰트 남용**:
   - `text-[8px]`, `text-[9px]`, `text-[10px]`, `text-[10.5px]`, `text-[11px]`, `text-[11.5px]`, `text-[12px]`, `text-[13px]`, `text-[13.5px]`, `text-[15px]` 등 총 17가지 크기가 구역별로 혼재하여 시각적 복잡도를 유발하고 가독성을 저해했습니다.

### 1.2 5단계 표준 타이포그래피 스케일 (`src/index.css` `@theme` 고정)
레이아웃 컨테이너의 `rem` 간격(`w-*`, `h-*`, `p-*`)을 보존하기 위해 `html { font-size: 13px; }`는 유지하되, 타이포그래피 토큰은 `@theme`에서 **절대 픽셀(px)**로 고정하여 어느 구역에서든 동일한 크기로 렌더링되도록 표준화했습니다.

| 단계 (Tier) | Tailwind 클래스 | 고정 크기 (px) | 행간 (`line-height`) | 권장 굵기 (`font-weight`) | 적용 구역 (Section Placement) |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Tier 1. Micro / Badge** | `text-[11px]` (하한선 `11.5px`~`12px`) | **11.5px ~ 12px** | `1.4` | `600 (semibold)` | 상태 배지(대기중/진행중/완료), 단축키 힌트, 보조 캡션 (`11.5px` 미만 사용 금지) |
| **Tier 2. Caption / Control** | `text-xs` | **12px** | `1.45` | `500 (medium)` ~ `600 (semibold)` | 상단 툴바 버튼, 필터 칩, 테이블 서브 헤더(단위/합계 라벨), 모달 필드 라벨 |
| **Tier 3. Body / Table Cell (기본)** | `text-sm` / `body` | **13.5px** | `1.5` | `400 (normal)` ~ `600 (semibold)` | 스프레드시트 본문 셀, 테이블 헤더(`13.5px`), 일반 입력 폼, 드롭다운 메뉴 |
| **Tier 4. Section / Modal Title** | `text-base` ~ `text-lg` | **15px ~ 17px** | `1.45` | `700 (bold)` | 대시보드 위젯/패널 타이틀, 모달 헤더 타이틀, 서브 섹션 제목 |
| **Tier 5. KPI / Hero Metric** | `text-xl` ~ `text-2xl` | **20px ~ 24px** | `1.3` | `700 (bold)` ~ `800 (extrabold)` | 상단 요약 카드(StatsCards), CE 대시보드 KPI 총액, 핵심 재무 지표 |

### 1.3 타이포그래피 개발 준수 규칙 (Mandatory Rules)
- **최소 가독성 하한선(Minimum Legibility Floor)**: 어떠한 경우에도 `11.5px` 미만의 폰트(`text-[8px]`, `text-[9px]`, `text-[10px]`)를 신규 작성하지 않습니다.
- **수치 데이터 정렬 (`tabular-nums`)**: 금액(KRW/USD), 비율(%), 수량, 날짜/버전 코드는 반드시 `tabular-nums` 클래스를 함께 부여하여 행간 자릿수 정렬을 유지합니다.
- **한글 단어 줄바꿈 보존**: 본문 및 테이블 셀은 `word-break: keep-all`을 기본 적용하여 한글 어절 중간이 끊기지 않도록 유지합니다.

---

## 2. 라이트 모드(Light Mode) & 배경색 항목 가독성 설계 가이드라인

### 2.1 기존 라이트 모드 배경색 가독성 불량 원인 진단
1. **다크 전용 팔레트 배경색(`#1e293b`, `#1e1b4b`, `#064e3b`, `#4c0519`, `#451a03`, `#3b0764`, `#083344`)의 미변환**:
   - 다크 모드에서 지정한 어두운 셀/헤더/행/KPI 카드 배경색이 라이트 모드에서도 그대로 유지되는 반면, 글자색은 라이트 모드 본문색(`#0f172a`, 짙은 남색/검정)으로 바뀌어 **어두운 배경 위에 검은 글자**가 배치되는 현상이 발생했습니다.
2. **반전된 밝은 표면(`bg-slate-800/900/950`, `bg-brand-surface`) 위의 `text-white` 충돌**:
   - 라이트 모드에서 `slate-800/900/950`이 흰색/밝은 회색(`#ffffff`, `#f8fafc`, `#e2e8f0`)으로 반전될 때, 하드코딩된 `text-white` 또는 `#ffffff` 인라인 스타일이 그대로 남아 **밝은 배경 위에 흰 글자**가 되어 읽히지 않는 문제가 있었습니다.
3. **테마 전환 시 메모이제이션(`React.memo`) 컴포넌트 미갱신**:
   - `NavBar`에서 `document.documentElement.classList`만 토글하고 하위 컴포넌트(`SpreadsheetRow` 등)에 리렌더링 신호가 전달되지 않아 인라인 배경/글자색이 즉시 변환되지 않았습니다.

### 2.2 라이트 모드 시맨틱 컬러 매핑 표준 (`src/utils/themeColorAdapter.ts` & `src/index.css`)
배경색이 들어간 모든 항목(제목열 헤더, 상위 그룹 헤더, 계층 행, 커스텀 셀 배경, KPI 카드, 수식 행)은 라이트 모드 전환 시 **고채도 파스텔 틴트(100~200 톤) 배경 + 고대비 딥 잉크(800~900 톤) 텍스트** 조합으로 자동 변환됩니다 (WCAG AA 4.5:1 이상, 권장 7:1 이상).

| 컬러 패밀리 | 다크 모드 배경 (Dark Bg) | 라이트 모드 변환 배경 (Light Pastel Bg) | 라이트 모드 텍스트 (Deep Ink Text) |
| :--- | :--- | :--- | :--- |
| **Slate (기본/중립)** | `#0f172a` / `#1e293b` | `#e2e8f0` / `#f1f5f9` | `#0f172a` (Slate 900) |
| **Indigo (인디고)** | `#1e1b4b` / `#312e81` | `#e0e7ff` (Indigo 100) | `#312e81` / `#3730a3` (Indigo 800~900) |
| **Emerald (에메랄드)** | `#064e3b` / `#065f46` | `#d1fae5` (Emerald 100) | `#065f46` / `#047857` (Emerald 700~800) |
| **Rose (로즈/경고)** | `#4c0519` / `#881337` | `#ffe4e6` (Rose 100) | `#9f1239` / `#be123c` (Rose 700~800) |
| **Amber (호박색/주의)** | `#451a03` / `#78350f` | `#fef3c7` (Amber 100) | `#92400e` / `#b45309` (Amber 700~800) |
| **Purple (보라)** | `#3b0764` / `#581c87` | `#f3e8ff` (Purple 100) | `#6b21a8` (Purple 800) |
| **Cyan / Sky (시안/블루)** | `#083344` / `#0c4a6e` | `#cffafe` / `#e0f2fe` | `#0e7490` / `#075985` (Cyan/Sky 800) |

### 2.3 추가 개발 시 라이트 모드 필수 준수 수칙
1. **인라인 배경색/글자색 적용 시 `themeColorAdapter.ts` 유틸리티 필수 사용**:
   - 컴포넌트 상단에서 `const isLightMode = useIsLightMode();`를 호출하여 테마 전환 이벤트를 구독합니다.
   - 인라인 배경색은 `adaptBgColorForTheme(bgColor, isLightMode)` 또는 셀 전용 `adaptCellBgStyleForTheme(cellBg, colBg, isLightMode)`를 통과시켜 적용합니다.
   - 인라인 글자색은 `adaptTextColorForTheme(textColor, isLightMode)`를 통과시켜 밝은 네온/화이트 텍스트가 라이트 모드에서 700~800 딥 톤으로 자동 변환되도록 합니다.
2. **표면(Surface) 위 텍스트 클래스 부여 규칙**:
   - 카드·테이블·입력창 등 테마에 따라 반전되는 표면(`bg-brand-surface`, `bg-slate-900`, `bg-slate-800`) 위에서는 절대 `text-white`를 단독 사용하지 않고 **`text-brand-on-surface`** 또는 **`text-slate-100`**(라이트 모드 시 `#0f172a`로 자동 매핑)을 사용합니다.
   - `text-white`는 오직 테마와 무관하게 짙은 단색을 유지하는 액센트 버튼(`bg-brand-primary`, `bg-indigo-600`, `bg-emerald-600`, `bg-rose-600` 등)에만 사용합니다.
