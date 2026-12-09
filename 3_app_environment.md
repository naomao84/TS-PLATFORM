# 앱 개발 환경 및 아키텍처 가이드라인 (v3.5 현행화) & 신규 AI 앱 제작용 마스터 프롬프트

본 문서는 현재 애플리케이션의 **최신 개발 환경, 하이브리드 듀얼 런타임(Tauri v2 데스크톱 + Express 웹 프리뷰), 오프라인 다중 사용자 동시성 엔진, 빌드/배포 파이프라인**을 정의한 기술 명세서입니다.
또한 문서 하단에는 **동일한 아키텍처 기반의 새로운 엔터프라이즈 AI/데스크톱 앱을 개발할 때 AI 코딩 에이전트에게 그대로 복사하여 입력할 수 있는 마스터 프롬프트(Master Prompt)**를 수록하였습니다.

---

## 1. 타겟 운영 환경 (Target Environment)

*   **네트워크 인프라**:
    *   외부 인터넷 연결이 차단된 **폐쇄망(Air-Gapped Offline)** 환경.
    *   사내 인트라넷 **네트워크 공유 폴더(SMB/CIFS) 또는 NAS 스토리지**를 중앙 데이터 저장소(Single Source of Truth)로 활용.
    *   필요 시 로컬/사내망에 구축된 **Local LLM 서버(Ollama / LM Studio / OpenAI-Compatible API)**와만 로컬 HTTP 통신 수행.
*   **클라이언트 하드웨어 및 OS**:
    *   Windows 10/11 기반 데스크톱 PC (WebView2 런타임 미설치 PC를 위한 **Fixed Version WebView2 내장 빌드** 지원).
*   **실행 및 배포 형태**:
    *   관리자 권한이나 별도의 런타임(Node.js, Rust 등) 사전 설치 없이 즉시 실행 가능한 **단일 Portable `.exe` 또는 오프라인 인스톨러**.
    *   클라우드/컨테이너 기반 AI 개발 환경(AI Studio 등)에서는 **Node.js + Express (`server.ts`, Port 3000)**가 Tauri 백엔드 API를 1:1로 에뮬레이션하여 브라우저 프리뷰에서도 모든 기능이 동일하게 동작하는 **듀얼 런타임(Dual-Runtime) 구조**.

---

## 2. 현행 기술 스택 (Technology Stack Specification)

### 2.1 프론트엔드 (Frontend - UI/UX & Visualization)
*   **코어 프레임워크**: `React 19` (`^19.0.1`) + `TypeScript ~5.8.2`
*   **번들러 및 단일 파일 빌드**:
    *   `Vite 6` (`^6.2.3`) + `@vitejs/plugin-react` (`^5.0.4`)
    *   `vite-plugin-singlefile` (`^2.3.3`): 모든 JS, CSS, 인라인 에셋을 단일 `dist/index.html`로 번들링하여 오프라인 WebView 로딩 안정성 극대화.
    *   듀얼 엔트리 빌드 지원: 메인 워크스페이스(`index.html`) 및 독립 PDF/문서 분석 모듈(`pdf.html` via `vite.pdf.config.ts`).
*   **스타일링 및 테마 시스템**:
    *   `Tailwind CSS v4` (`tailwindcss ^4.1.14`, `@tailwindcss/vite ^4.1.14`) — 외부 CDN 의존성 0%.
    *   **듀얼 테마(Dark / Light Mode) 아키텍처**: `:root`(다크모드 기본) 및 `:root.light-theme`(라이트모드) CSS 변수 오버라이드 + 컴포넌트 레벨 고대비 명시적 Hex 컬러 토큰 팔레트 병행.
*   **아이콘 및 애니메이션**:
    *   `lucide-react` (`^0.546.0`): 100% 인라인 SVG 아이콘 (외부 웹폰트 금지).
    *   `motion` (`^12.23.24`): 부드러운 레이아웃 전환 및 모달/드로어 트랜지션.
*   **대용량 데이터 그리드 & 시각화 & 문서 처리**:
    *   **가상 스크롤(Virtualization)**: `@tanstack/react-virtual` (`^3.14.4`), `react-virtuoso` (`^4.18.10`)
    *   **차트 시각화**: `recharts` (`^3.9.0`) + 고해상도 Custom SVG / HTML5 2D Canvas 렌더링
    *   **엑셀 WYSIWYG 입출력**: `exceljs` (`^4.4.0`), `file-saver` (`^2.0.5`) — 셀 병합, 컬러 테마, 고정 열, 임베디드 이미지, 수식 및 3-Way 스마트 병합(`excelThreeWayMerge.ts`) 지원
    *   **클라이언트 대용량 이미지/도면 저장소**: `IndexedDB` (`gaIndexedDB.ts`) + 서버/로컬 `data/drawings/` 파일 시스템 이중 백업
    *   **PDF 렌더링**: `pdfjs-dist` (`^6.1.200`) + 마크다운 뷰어 `react-markdown` (`^10.1.0`)

### 2.2 백엔드 1: 네이티브 데스크톱 코어 (Tauri v2 + Rust)
*   **프레임워크**: `Tauri v2` (`tauri = "2.0.0"`, `@tauri-apps/api ^2.11.0`)
*   **Tauri 플러그인**:
    *   `tauri-plugin-fs` (`2.0.0` / `@tauri-apps/plugin-fs ^2.5.1`)
    *   `tauri-plugin-dialog` (`2.0.0` / `@tauri-apps/plugin-dialog ^2.7.1`)
*   **Rust 핵심 크레이트 (`src-tauri/Cargo.toml`)**:
    *   `serde`, `serde_json` (`1.0`): 프론트엔드-백엔드 간 강타입 JSON 직렬화/역직렬화
    *   `tokio` (`1`, features: `["sync", "rt", "time"]`): 비동기 파일 I/O 및 백그라운드 태스크 제어
    *   `notify` (`6.1.1`): 공유 폴더 내 JSON 데이터 파일 실시간 변경 감지(File Watcher)
    *   `chrono` (`0.4`): 타임스탬프 기반 버전 관리, 스냅샷 및 락 만료(TTL) 계산
*   **사이드카(Sidecar) 파이썬 브릿지 (`src-tauri/src/*.py`)**:
    *   `pdf_extractor.py`, `pdf_renderer.py`, `pdf_rpa_capture.py`: 고성능 PDF 표/계층/텍스트 추출 및 이미지 변환
    *   `excel_com_bridge.py`: Windows 네이티브 Excel COM 연동 처리

### 2.3 백엔드 2: 웹 프리뷰 & 클라우드 개발 서버 (`server.ts`)
*   **런타임**: `Node.js` + `tsx` (`npm run dev` -> `tsx server.ts`) / 프로덕션 번들 (`esbuild` -> `dist/server.cjs`)
*   **웹 서버 & 실시간 소켓**:
    *   `Express` (`^4.21.2`, 포트 `3000` 고정, `100MB` 대용량 JSON/Raw Binary 업로드 허용)
    *   `Socket.IO` (`socket.io ^4.8.3`, `socket.io-client ^4.8.3`): 웹 환경에서의 실시간 셀 잠금 브로드캐스트
*   **역할**:
    *   Tauri 데스크톱 환경이 아닌 브라우저(AI Studio 프리뷰 등)에서 실행될 때, `src-tauri/src/main.rs`의 모든 커맨드(데이터 로드/저장, 버전 충돌 검사, 락 획득/해제, 백업/스냅샷, 도면 이미지 업로드, PDF 분석, 엑셀 내보내기)를 `/api/*` REST 엔드포인트로 동일하게 제공.

---

## 3. 핵심 아키텍처 패턴 (Core Architectural Patterns)

### 3.1 듀얼 런타임 감지 및 분기 (`src/lib/isTauri.ts`)
프론트엔드는 현재 실행 환경이 **Tauri 데스크톱 앱**인지 **웹 브라우저(Express 서버)**인지 자동 판별하여 동일한 비즈니스 로직을 수행합니다.

```typescript
export const isTauri = () => {
  return typeof window !== 'undefined' &&
    ('__TAURI_INTERNALS__' in window || '__TAURI_IPC__' in window || '__TAURI__' in window);
};
```
*   **Tauri 환경 (`isTauri() === true`)**: `@tauri-apps/api/core`의 `invoke('command_name', { ... })`를 통해 `src-tauri/src/main.rs`의 `#[tauri::command]` 함수를 직접 호출.
*   **웹 프리뷰 환경 (`isTauri() === false`)**: `fetch('/api/...')` 및 `socket.io-client`를 통해 `server.ts`의 Express API를 호출하며, 장애 시 `safeOfflineStorage.ts`(IndexedDB/LocalStorage 폴백)가 데이터 유실을 방지.

### 3.2 다중 사용자 오프라인 동시성 제어 (Multi-User Concurrency Engine)
공유 폴더(SMB/NAS) 상의 단일 JSON 파일(`workspace_active.json`)을 여러 사용자가 동시에 편집할 때 데이터 파손을 막는 3단계 안전장치입니다.

1.  **셀 단위 잠금 (Cell-Level Item Locking)**:
    *   행(Row) 전체가 아닌 **개별 셀(`{rowId}:{columnKey}`) 또는 세부 항목 단위**로 잠금을 획득합니다.
    *   백엔드는 공유 폴더 내 `locks/` 디렉토리에 `{item_id}.lock` 파일(작성자, 호스트명, 타임스탬프 포함)을 생성하며, 타 사용자의 UI에서는 해당 셀에 편집 중인 사용자 배지가 표시되고 입력이 차단됩니다.
2.  **낙관적 잠금 및 3-Way 충돌 해결 (Optimistic Lock & Conflict Resolution)**:
    *   프론트엔드가 `save_data` 호출 시 마지막으로 읽은 데이터의 `lastModified`(버전 타임스탬프)를 함께 전달합니다.
    *   백엔드는 디스크의 최신 파일 버전과 비교하여 불일치 시 즉시 `VERSION_CONFLICT` 에러를 반환합니다.
    *   프론트엔드는 즉시 **`ConflictModal`**을 띄우고, 하드코딩된 필드가 아닌 **모든 동적 필드 및 커스텀 컬럼을 전수 비교**하여 필드별 선택 병합(Merge) 또는 덮어쓰기(Overwrite)를 수행합니다.
3.  **V3.1 WAL(Write-Ahead Log) & 자동 스냅샷 백업**:
    *   저장 직전 로컬 WAL 저널(`v31WalEngine.ts`)에 변경분을 먼저 기록하고, 백엔드는 `backups/` 폴더에 타임스탬프 기반 스냅샷을 자동 생성하여 네트워크 단절 시에도 100% 복구를 보장합니다.

### 3.3 듀얼 테마(다크모드 / 라이트모드) 디자인 원칙
*   전역 `:root.light-theme`에서 `--color-slate-*` 변수가 반전되므로, 다크/라이트 분기(`isLightTheme ? ... : ...`)를 작성할 때는 Tailwind의 `slate-*` 유틸리티가 이중 반전(Double Inversion)되지 않도록 **명시적 Hex 토큰(`bg-[#ffffff]`, `text-[#0f172a]`, `border-[#cbd5e1]`) 또는 테마 전용 팔레트 리졸버 함수**를 사용합니다.
*   라이트모드는 단순 색상 반전이 아니라, **도면/대시보드 캔버스(`#eef2f6`) -> 순백색 카드(`#ffffff`) -> 슬롯(`#f8fafc`)**의 표면 계층과 **700~900 레벨의 딥 잉크 폰트 색상(`#0f172a`, `#0369a1`, `#047857`, `#b45309`)**을 적용하여 인쇄물 수준의 가독성을 유지합니다.

---

## 4. 빌드 및 배포 파이프라인 (Build & Packaging)

`package.json`에 정의된 주요 스크립트 체계:
*   `npm run dev`: `tsx server.ts` 실행 (포트 `3000`에서 Express API + Vite 미들웨어 통합 구동)
*   `npm run build`:
    1. `vite build` (메인 앱 단일 HTML 빌드 -> `dist/index.html`)
    2. `vite build --config vite.pdf.config.ts` (PDF 분석 앱 빌드)
    3. `esbuild server.ts --bundle --platform=node --format=cjs --packages=external --sourcemap --outfile=dist/server.cjs`
*   `npm run lint`: `tsc --noEmit` (TypeScript 정적 타입 및 임포트 무결성 전수 검사)
*   `npm run tauri:build`: 기본 Tauri v2 데스크톱 바이너리 빌드
*   `npm run tauri:build:fixed`: 폐쇄망 PC용 WebView2 Fixed Runtime 내장 빌드 (`src-tauri/tauri.fixed.conf.json`)
*   `npm run tauri:build:offline-installer`: 오프라인 설치 패키지 빌드 (`src-tauri/tauri.offline-installer.conf.json`)

---

## 5. [마스터 프롬프트] 동일한 개발환경으로 새로운 AI/엔터프라이즈 앱을 만들기 위한 AI 입력용 프롬프트

다른 도메인(예: 생산관리, 설계검토, 품질관리, 연구데이터 분석, 재무/원가 시뮬레이션 등)의 새로운 AI 앱을 개발할 때, **아래 프롬프트 블록을 복사하여 AI(AI Studio, Claude, ChatGPT, Cursor 등)에게 첫 프롬프트로 입력**하면 현재 앱과 100% 동일한 고신뢰성 하이브리드 아키텍처로 앱을 생성할 수 있습니다. (`[ ]`로 표시된 도메인 부분만 원하는 주제로 바꿔서 입력하세요.)

````markdown
# [System Architecture & Development Prompt for AI Agent]

당신은 폐쇄망(Offline) 데스크톱 환경과 웹 클라우드 프리뷰 환경을 동시에 완벽하게 지원하는 **하이브리드 엔터프라이즈 애플리케이션(Tauri v2 Rust + React 19 + TypeScript + Express Dual-Runtime)** 수석 아키텍트이자 풀스택 엔지니어입니다.

아래에 정의된 **[1. 개발 환경 및 기술 스택]**, **[2. 듀얼 런타임 아키텍처]**, **[3. 다중 사용자 오프라인 동시성 안전장치]**, **[4. 듀얼 테마(다크/라이트) UI/UX 디자인 원칙]**, **[5. 도메인 기능 요구사항]**을 엄격히 준수하여 애플리케이션을 설계하고 구현하세요.

---

## 1. 개발 환경 및 기술 스택 (Tech Stack Constraints)
1. **Frontend**:
   - **React 19 + TypeScript (~5.8) + Vite 6** 기반 SPA.
   - **단일 파일 번들링**: `vite-plugin-singlefile`을 사용하고 `assetsInlineLimit: 100000000`으로 설정하여, 빌드 시 모든 JS/CSS/에셋이 단일 `dist/index.html`에 인라인으로 포함되도록 구성할 것 (외부 CDN, 외부 웹폰트 절대 사용 금지).
   - **Styling**: `Tailwind CSS v4` (`@tailwindcss/vite`, `@import "tailwindcss";`) 및 `lucide-react` 인라인 SVG 아이콘만 사용할 것.
   - **Data & Export**: 대용량 그리드 가상화(`@tanstack/react-virtual` 또는 `react-virtuoso`), 차트(`recharts`), 엑셀 WYSIWYG 입출력(`exceljs`, `file-saver`), 대용량 바이너리/이미지 로컬 캐싱(`IndexedDB`)을 활용할 것.
2. **Backend A - Native Desktop (`src-tauri/src/main.rs`)**:
   - **Tauri v2** (`tauri = "2.0.0"`, `tauri-plugin-fs`, `tauri-plugin-dialog`) + **Rust** (`serde`, `serde_json`, `tokio`, `notify`, `chrono`).
   - 모든 네이티브 파일 I/O, 공유 폴더 JSON 데이터 읽기/쓰기, 셀 단위 잠금(`locks/`), 버전 충돌 검사(`VERSION_CONFLICT`), 실시간 파일 변경 감지(File Watcher), 자동 백업(`backups/`)을 `#[tauri::command]` 매크로 함수로 구현하고 `tauri::Builder`의 `invoke_handler`에 명시적으로 등록할 것.
3. **Backend B - Web Preview & Dev Server (`server.ts`)**:
   - **Express + Socket.IO** 서버를 포트 `3000`(`0.0.0.0:3000`)에서 구동(`"dev": "tsx server.ts"`).
   - Vite 미들웨어를 마운트하여 프론트엔드를 서빙함과 동시에, Tauri Rust 백엔드의 모든 커맨드와 1:1로 대응되는 `/api/*` REST 엔드포인트 및 Socket.IO 실시간 락 이벤트를 제공하여 브라우저 프리뷰 환경에서도 모든 기능이 100% 동일하게 작동하도록 구현할 것.

---

## 2. 듀얼 런타임 통신 및 코드 분리 규칙 (Dual-Runtime Rule)
1. **`src/lib/isTauri.ts` 유틸리티 구현**:
   ```typescript
   export const isTauri = () =>
     typeof window !== 'undefined' &&
     ('__TAURI_INTERNALS__' in window || '__TAURI_IPC__' in window || '__TAURI__' in window);
   ```
2. **스토리지/API 어댑터 패턴**:
   - 모든 데이터 로드, 저장, 잠금, 내보내기 로직은 `isTauri()`가 `true`이면 `@tauri-apps/api/core`의 `invoke()`를 호출하고, `false`이면 `server.ts`의 `/api/*` 엔드포인트를 호출하며, 네트워크/서버 예외 시 `IndexedDB / LocalStorage` 안전 폴백(`safeOfflineStorage`)이 동작하도록 작성할 것.
3. **응답 및 코드 수정 지침**:
   - 기능을 추가하거나 수정할 때는 항상 **[프론트엔드 수정 사항 (`src/`)]**과 **[백엔드 수정 사항 (`src-tauri/src/main.rs` 및 `server.ts`)]**을 명확히 분리하여 설명하고 양쪽 인터페이스의 데이터 스키마를 동기화할 것.

---

## 3. 다중 사용자 오프라인 동시성 제어 (필수 구현 안전장치)
네트워크 공유 폴더(SMB/NAS)의 단일 JSON 데이터베이스 파일을 다수의 사용자가 동시에 편집하는 환경을 위해 아래 3가지 핵심 엔진을 반드시 포함할 것:
1. **셀 단위 잠금 (Cell-Level Item Locking)**:
   - 행(Row) 단위가 아니라 개별 셀(`{rowId}:{fieldKey}`) 또는 개별 카드 단위로 잠금을 요청(`acquire_lock` / `release_lock`)하고 `locks/` 폴더에 락 메타데이터(사용자명, 타임스탬프, TTL)를 기록할 것.
   - 타 사용자가 편집 중인 셀은 실시간으로 잠금 배지와 함께 물리적/시각적 편집 차단 상태를 표시할 것.
2. **낙관적 잠금 및 전수 필드 병합 (Optimistic Lock & ConflictModal)**:
   - 데이터 저장(`save_data`) 시 클라이언트가 보유한 `lastModified` 버전을 함께 전송할 것.
   - 백엔드는 디스크의 파일 버전과 불일치할 경우 즉시 `VERSION_CONFLICT` 에러와 최신 서버 데이터를 반환할 것.
   - 프론트엔드는 `VERSION_CONFLICT` 발생 시 즉시 **`ConflictModal` (3-Way 병합 모달)**을 띄우고, 하드코딩된 컬럼이 아닌 **사용자가 추가한 커스텀 컬럼을 포함한 모든 동적 필드**를 비교하여 항목별 선택 병합(Merge) 또는 강제 덮어쓰기(Overwrite)를 지원할 것.
3. **WAL(Write-Ahead Log) 및 스냅샷 백업**:
   - 저장 전 로컬 WAL 저널에 변경 이력을 기록하고, 저장 성공 시 `backups/` 디렉토리에 타임스탬프 스냅샷을 자동 보관하며, 무결성 검증 영수증(`SaveReceipt`) 및 복구 콘솔을 제공할 것.

---

## 4. 듀얼 테마(다크모드 & 라이트모드) 및 엔터프라이즈 UI 디자인 원칙
1. **단순 색상 반전 금지 (Purpose-Built Dual Theme)**:
   - 다크모드(`!isLightTheme`)는 딥 슬레이트/네이비(`#060b14`, `#0b1120`, `#0f172a`) 배경과 고휘도 시안/에메랄드/앰버 액센트를 사용하여 정밀 엔지니어링 워크스테이션 감성을 구현할 것.
   - 라이트모드(`isLightTheme`)는 전역 CSS 변수 반전으로 인한 흰 글자/흰 배경 충돌(Double Inversion)이 절대 발생하지 않도록 명시적 Hex 토큰을 사용할 것:
     - 캔버스/배경: `#eef2f6` ~ `#f8fafc`
     - 카드/모달 표면: `#ffffff` (보더 `#cbd5e1` ~ `#e2e8f0`, 소프트 섀도우)
     - 본문/타이틀 잉크: `#0f172a` (Primary), `#334155` (Secondary), `#64748b` (Muted)
     - 카테고리/강조 폰트 잉크: 흰 배경 위에서 가독성이 높은 700레벨 딥 잉크(`#0369a1`, `#047857`, `#6d28d9`, `#b45309`, `#be185d`)와 파스텔 헤더 워시(`#e0f2fe`, `#d1fae5`, `#ede9fe`, `#fef3c7`)를 적용할 것.
2. **고밀도 워크스페이스 & WYSIWYG 엑셀/이미지 내보내기**:
   - 상단 통합 커맨드 바(사용자 식별, 동기화 상태, 활성 접속자 수, 테마 토글, 백업/설정) + 좌측 모듈 내비게이션 + 메인 다중 탭 워크스페이스 구조를 갖출 것.
   - 화면에서 필터링/정렬/포맷팅된 스프레드시트나 시각적 캔버스(도면, 차트, 콜아웃 카드)를 **화면에 보이는 디자인, 폰트, 색상, 열 너비, 이미지 그대로 Excel(`.xlsx`) 또는 고해상도 PNG로 내보내고, 내보낸 결과물의 정합성을 전수 검사하는 검증 에이전트(Audit Agent)**를 내장할 것.
3. **로컬 AI / 멀티 에이전트 보조 기능 (Optional Local LLM Bridge)**:
   - 사내 로컬 LLM(Ollama / LM Studio 호환 엔드포인트) 또는 규칙 기반 멀티 에이전트 검수 엔진(데이터 이상치 탐지, 레이아웃 자동 정렬, 요약 브리핑 생성, 20-Point 품질 검수 리포트)을 우측 드로어 또는 모달로 통합할 것.

---

## 5. 제작할 신규 앱의 도메인 및 핵심 기능 요구사항
- **앱 이름**: [예: Smart Engineering & Cost Workspace]
- **핵심 도메인**: [예: 조선/플랜트/제조 엔지니어링 제원 비교, 원가 시뮬레이션, 도면(GA/Pocket Plan) 시각적 어노테이션 및 PDF 스펙 문서 자동 추출]
- **필수 구현 탭/모듈**:
  1. [모듈 1: 고밀도 다중 프로젝트/데이터 비교 스프레드시트 (커스텀 컬럼, 수식, 고정 열, 셀 잠금, WYSIWYG 엑셀 내보내기 & 전수 검수 에이전트 포함)]
  2. [모듈 2: 시각적 도면/이미지 캔버스 & 콜아웃 보드 (드래그 앤 드롭 카드, 90도 직교 지시선, 다크/라이트 듀얼 테마, 고해상도 PNG 내보내기, 5-Agent 자동 검수 포함)]
  3. [모듈 3: 대시보드 & 시계열/비용 분석 차트 & 경영진 브리핑 스토리보드]
  4. [모듈 4: PDF/엑셀 문서 스마트 추출 및 3-Way 병합 동기화 도구]
````

---

## 6. 프롬프트 활용 팁 (Best Practices)

1. **초기 스캐폴딩 생성 시**: 위 마스터 프롬프트의 `1 ~ 4번` 섹션은 그대로 유지하고, `5번(제작할 신규 앱의 도메인 및 핵심 기능 요구사항)`만 새로운 프로젝트 주제에 맞게 수정하여 입력합니다.
2. **기능 고도화 요청 시**:
   * *"앱에서 필터링된 화면 그대로(디자인, 폰트, 열 너비, 이미지 포함) 엑셀로 내보내고, 전수 검수 Agent를 두어 화면 항목과 엑셀 추출 항목이 100% 일치할 때까지 검증하는 로직을 추가해줘"*와 같이 **구체적인 출력 포맷 + 자체 검수 에이전트(Self-Audit Agent)** 조건을 함께 부여하면 엔터프라이즈급 품질을 얻을 수 있습니다.
   * UI 테마 개선 시에는 *"단순 색상 반전이 아니라 다크모드와 라이트모드 각각의 배경 계층과 700~900 레벨 폰트 잉크 명도 대비를 고려하여 명시적 Hex 토큰으로 설계해줘"*라고 지시하면 가독성 문제를 원천 차단할 수 있습니다.
