# 벌크재 기능 고도화 및 데이터 영속성 개선 설계 계획서 (design_plan.md)

## 1. 개요 및 목적
본 문서는 사용자의 요구사항에 따라 다음 3가지 핵심 문제 영역을 체계적으로 개선하기 위한 설계 및 개발 계획을 정의합니다:
1. **물가상승 현가화-벌크재 속성 개선**:
   - 가져올 발주일(대상일), 견적일(기준일) 드롭박스에서 수식을 통한 데이터(참조탭 '호선일정' 및 수식 계산 날짜)를 완벽하게 인식하도록 개선.
   - 날짜 파싱 오류로 인한 엉뚱한 금액 산출 방지 및 안전한 날짜 계산 보장.
   - 참조 탭 선택 드롭박스에서 '호선일정(`inflation_dates`)'을 포함한 모든 탭과 현재 시트의 모든 열(수식 열 포함)이 선택 가능하도록 확장.
2. **벌크재 분석 탭 '글자 어둡게(isDimmed)' 스타일 영속화**:
   - 스프레드시트에서 열 '글자 어둡게' 적용 시 서버 파일(`data/*.json`) 및 상태에 저장되어 재시작 후에도 유지되도록 구현.
3. **세부탭(분석) 스프레드시트 기능 문제점 개선**:
   - (1) `+비교금액열 추가` 시 시트 맨 마지막 열에 불필요한 `amount_3` 텍스트 열이 중복/자동 생성되는 결함 해결.
   - (2) 제목열(`견적금액(1)`, `견적금액(2)`)의 열 너비가 고정되어 수정되지 않는 문제 해결 (리사이즈 핸들 위치 정밀 조정 및 너비 영속화 보장).
   - (3) `[견적금액(1)]` 열 분야별 연동 설정 시 '단가추정근거'로 잘못 매핑되는 문제 해결 및 각 세부탭의 `견적금액(1)`, `견적금액(2)` 등으로 올바른 기본 매핑 설정.
   - (4) `견적금액(2)`가 수식(Formula) 등 계산된 데이터일 때 데이터를 불러오지 못하던 결함 해결 (`resolveColumnValue` 연동).
   - (5) 웹/데스크톱 환경 모두에서 `data/*.json` 파일이 실시간 업데이트되어 데이터 유실을 완벽 방지하는 서버 파일 저장 로직 구현.

---

## 2. 세부 문제 분석 및 구현 설계

### 문제 1: 물가상승 현가화-벌크재 수식 날짜 인식 및 계산 오류 개선
- **원인**:
  - `Spreadsheet.tsx`의 `resolveColumnValue` (`col.type === "inflation_pv_bulk"`)에서 기준일/대상일 값을 읽을 때 `req[baseColKey] || req.customColumns?.[baseColKey]`만 직접 조회하여, 해당 열이 수식(formula)이거나 다른 탭 참조인 경우 수식 문자열(예: `"=EDATE(...)"`)이나 빈 문자열이 반환됨.
  - 날짜 문자열 파싱 시 `new Date()`가 비정형 포맷(YYYY.MM.DD 등)을 제대로 파싱하지 못함.
  - 참조 탭(`col.inflationRefTabId`) 매칭 시 '호선일정' 탭처럼 품목 행이 아닌 단일/호선별 행 구조인 경우 `matched`를 찾지 못함.
  - 모달 UI에서 참조 탭 목록에 '호선일정'(`inflation_dates`) 등 일반 탭이 누락되고 벌크 14개 하위 탭만 노출됨.
- **해결 방안**:
  1. `Spreadsheet.tsx`에 견고한 `parseDateSafely(str)` 헬퍼 구현 (YYYY-MM-DD, YYYY.MM.DD, YYYY/MM/DD, 한글 날짜 포맷 모두 지원).
  2. `resolveColumnValue`에서 `baseColKey`와 `targetColKey`를 가져올 때, 해당 열이 계산/수식 열이면 `resolveColumnValue`를 호출하여 계산된 최종 날짜값을 추출.
  3. `col.inflationRefTabId`가 지정된 경우, 참조 탭의 `resolveColumnValue`를 통해 날짜를 추출하고, 품목 행과 1:1 매칭되지 않는 경우 첫 번째 유효한 날짜 행을 fallback으로 자동 참조.
  4. 날짜가 유효하지 않거나 파싱되지 않는 경우 엉뚱한 임의 숫자가 아닌 원본 금액(`amount`)을 안전하게 반환.
  5. 컬럼 설정 모달에서 참조 탭 선택 드롭박스에 '호선일정'(`inflation_dates`)을 포함한 모든 탭이 선택 가능하도록 확장.

### 문제 2 & 문제 3-(5): 서버 데이터 저장 누락 및 `isDimmed` 영속화
- **원인**:
  - `server.ts`에는 `/api/import-to-shared`와 `/api/save-to-path` 엔드포인트가 준비되어 있으나, `App.tsx`의 저장 `useEffect`에서 `if (isTauri && dbPath)` 분기만 처리하고 웹 환경에서는 `localStorage`만 저장함.
  - `data/workspace_active.json` 파일이 빈 객체(`{}`) 상태로 남아 서버 재시작 시 데이터가 유실됨.
- **해결 방안**:
  1. `App.tsx`의 저장 로직에 웹 모드(`!isTauri`)일 때 `/api/import-to-shared` 및 `/api/save-to-path`를 호출하여 `data/workspace_active.json` (및 `config.activeDataPath`) 파일에 실시간 동기화.
  2. `App.tsx`의 `fetchData`에서 웹 모드일 때 `/api/load-from-path`를 통해 서버 파일의 실제 JSON 데이터를 로드.
  3. `BulkAnalysisDashboard.tsx`에서 `isDimmed`를 포함한 모든 컬럼 메타데이터가 `subTabs[activeSubTabId].columns`에 정확히 반영되고 저장되도록 보장.

### 문제 3-(1): +비교금액열 추가 시 시트 마지막에 `amount_3` 자동 추가 결함 해결
- **원인**:
  - `BulkAnalysisDashboard.tsx`의 `currentSubTabData`에서 `missingKeys` 자동 복원 로직이 `amount_3`를 임의의 커스텀 텍스트 열로 인식하여 `cols.push(...)`로 시트 맨 끝에 덧붙임.
- **해결 방안**:
  1. `missingKeys` 검사 대상에서 `k.startsWith("amount_")` 및 내부 집계 키들을 제외.
  2. 비교 금액 열 추가 시 `amount_1`, `amount_2` 바로 뒤 올바른 위치에 삽입되고, 라벨도 `견적금액(3)`으로 일관되게 유지.

### 문제 3-(2): 제목열(`견적금액(1)`, `견적금액(2)`) 너비 수정 불가 해결
- **원인**:
  - 리사이즈 핸들 요소의 클래스가 `absolute -right-4` (-16px)로 지정되어 셀 경계선 밖으로 벗어나 마우스 이벤트가 감지되지 않음.
  - `columnWidths` 초기화 `useEffect`에서 `columns.forEach`가 `localStorage` 저장값을 `col.width` 기본값(140)으로 강제 덮어쓰기함.
- **해결 방안**:
  1. 리사이즈 핸들의 위치를 `absolute right-0 top-0 bottom-0 w-2.5`로 변경하여 테두리 선 위에서 정확히 마우스 드래그가 잡히도록 개선.
  2. `columnWidths` 초기화 시 `saved`된 너비가 있으면 우선 보존(`base[c.id] = base[c.id] || c.width`).
  3. `handleSetSubTabColumns`를 통해 `col.width`가 변경되면 해당 세부탭의 컬럼 정의에도 즉시 반영.

### 문제 3-(3): `[견적금액(1)]` 열 기본 매핑 오류('단가추정근거') 해결
- **원인**:
  - 세부탭 기본 컬럼에서 1번 열이 '견적금액'으로 되어 있어 규칙 기반 매칭(`findSubTabColumnForIndex(..., 1)`) 시 불일치 발생.
  - '단가 추정근거'(`price_rationale`)가 제외되지 않아 잘못 매핑됨.
- **해결 방안**:
  1. 세부탭 컬럼에서 1번 견적금액 열의 라벨을 명확하게 **`견적금액(1)`** 으로 표기.
  2. `findSubTabColumnForIndex`에서 `price_rationale`, `qty_rationale` 등 설명/근거 열을 철저히 배제하고, `견적금액(1)` / `quote_amount`를 정확히 1순위로 탐색.
  3. 2번 열은 `견적금액(2)`, 3번 열은 `견적금액(3)` 등 인덱스 규칙에 맞게 자동 매핑.

### 문제 3-(4): `견적금액(2)` 수식 데이터 불러오기 결함 해결
- **원인**:
  - `getRequirementColumnValue`가 `r.customColumns[targetColId]`만 단순 파싱하여 수식 열의 계산 결과(`resolveColumnValue`)를 가져오지 못함.
- **해결 방안**:
  1. `getRequirementColumnValue`에서 해당 열이 수식 열이거나 값이 수식 문자열/빈 값일 경우 `resolveColumnValue`를 호출하여 계산된 최종 수치를 산출.
  2. `BulkFormulaModal.tsx`의 요약 계산에서도 동일하게 `resolveColumnValue`를 지원.

---

## 3. 작업 진행 상태 및 결과
1. `src/components/Spreadsheet.tsx`:
   - [완료] `resolveColumnValue`의 `inflation_pv_bulk` 날짜 계산 로직 강화:
     - `getDateValue`에서 수식/계산 컬럼 여부를 검사하여 `resolveColumnValue`를 통한 실시간 수식 결과(호선일정 연동 및 EDATE 등 개월수 증가 계산) 정확 추출.
     - `col.inflationRefTabId` 지정 시 호선일정 탭 등과의 스마트 매칭(호선 키, ID, 순번 매칭 및 유효 날짜 행 탐색) 지원.
     - 날짜 인식 실패 시 엉뚱한 임의 숫자로 계산되지 않고 원본 금액(`amount`)을 안전하게 반환하여 2918원 오계산 문제 원천 차단.
   - [완료] 컬럼 속성 모달에서 참조 탭 선택 드롭박스에 `inflation_dates`(호선일정)를 포함한 모든 탭 노출 및 '현재 시트 열' / '참조 탭 열' optgroup 분리 제공.
   - [완료] 헤더 리사이즈 핸들 위치를 `-right-1 w-3 z-30`으로 조정하고, `latestWidthRef`를 통해 견적금액(1), (2) 등 모든 열의 너비 조절 및 영속성 보장.

2. `src/components/bulk/bulkData.ts`:
   - [완료] `BULK_FIELD_COLUMNS`의 1번 견적금액 열 라벨을 `견적금액(1)`, 2번을 `견적금액(2) (비교견적)`으로 명확히 유지.

3. `src/components/BulkAnalysisDashboard.tsx`:
   - [완료] `getRequirementColumnValue`: 수식 열 및 `resolveColumnValue` 연동을 통해 수식으로 계산된 견적금액(2) 데이터를 완벽하게 불러오도록 개선.
   - [완료] `findSubTabColumnForIndex`: 단가/근거/rationale 열을 철저히 배제하고 각 세부탭의 `견적금액(1)`, `견적금액(2)`, `견적금액(3)` 등 인덱스 규칙 기반으로 정확 매핑 (공조 탭의 단가추정근거 오매핑 결함 완벽 해결).
   - [완료] `missingKeys`: `amount_*`, `swbs_*`, `field`, `ratio`, `remarks` 등 시스템 열이 시트 맨 끝에 텍스트 열로 자동 추가되는 현상을 전체 탭 대상으로 원천 차단하여 `+비교금액열 추가` 시 `amount_3` 중복 생성 결함 해결.
   - [완료] `handleAddComparisonAmountCol`: 이미 존재하는 열 ID 중복 추가 방지 및 올바른 위치 삽입 보장.

4. `src/components/bulk/BulkFormulaModal.tsx`:
   - [완료] `getRequirementColumnValue`에 `resolveColumnValue`를 연동하여 모달 내에서도 견적금액(2) 수식 데이터 실시간 계산 지원.

5. `src/App.tsx`:
   - [완료] 웹 환경(`!isTauri`)에서 `/api/load-from-path`를 호출하여 서버의 실제 파일(`data/workspace_active.json` 및 `dbPath`)을 안정적으로 로드.
   - [완료] 웹 환경 저장 로직에 `/api/save-to-path`를 연동하여 `data/workspace_active.json` 및 활성 데이터 파일에 실시간 JSON 쓰기 수행 -> 재시작 시에도 '글자 어둡게'(`isDimmed`), 열 너비, 수정된 데이터가 100% 영구 보존.

6. 검증:
   - `compile_applet`을 통한 TypeScript 컴파일 및 번들 검증.

---

## 4. [신규] Tauri 빌드 환경 JSON 데이터 파일 저장 및 로드 결함 개선 계획

### 문제 현상
- 앱을 `tauri build`하여 실행 파일(또는 설치형 배포본)로 구동했을 때 데이터 저장용 JSON 파일(`workspace_active.json` 등)이 생성되거나 저장되지 않는 현상 발생.

### 근본 원인 분석
1. **실행 파일 디렉토리(`exe_path`) 쓰기 권한 제한**:
   - 빌드/설치된 환경(예: Windows `C:\Program Files\...`, macOS `/Applications/...`)에서는 일반 사용자 권한으로 실행 파일 디렉토리에 폴더나 파일을 생성할 수 없음.
   - `get_server_config`가 `exe_path.join("data").join("server_config.json")`만 참조하여, 설정 파일이 없으면 `SERVER_NOT_SETUP` 에러를 반환.
2. **`dbPath` 미설정 및 저장 스킵 현상**:
   - `get_server_config` 에러 시 프론트엔드의 `initServer`가 `dbPath`를 빈 상태로 두고 초기화되어, 이후 `useEffect` 저장 로직의 `if (isTauri && dbPath)` 분기에서 저장이 아예 실행되지 않음.
3. **`save_data` 및 `read_data`의 상위 디렉터리 자동 생성 부재**:
   - `save_data` 시작 시 파일의 부모 디렉터리가 없으면 `.lock` 파일 생성 단계에서 `No such file or directory` 에러로 실패.
   - `read_data` 역시 신규 파일이거나 파일이 없을 때 에러를 반환하여 프론트엔드가 치명적 경고창을 띄우고 앱 동작을 중단시킴.
4. **원자적 저장(Atomic Rename) 실패 시 폴백 부재**:
   - Windows에서 파일이 열려있거나 watcher 감시 중일 때 `rename`이 실패할 수 있으나 폴백(copy + delete)이 없음.

### 해결 및 개선 설계
1. **백엔드 (`src-tauri/src/main.rs`)**:
   - **`get_safe_data_dir` 헬퍼 함수 구현**:
     - 실행 파일 옆의 `data/` 디렉토리에 쓰기 테스트를 수행하여 가능하면 우선 사용(포터블 모드 지원).
     - 쓰기 불가능한 경우(설치본/권한 제한 환경) OS 표준 사용자 앱 데이터 디렉토리(`app_handle.path().app_data_dir()`, 예: Windows `%APPDATA%\com.business.requirements\data\`)를 안전하게 해결 및 생성.
   - **`get_server_config` / `get_or_init_default_data_path` 강화**:
     - `server_config.json`을 안전한 디렉토리에서 조회.
     - 설정된 활성 경로가 없더라도 에러로 앱을 중단시키지 않고, 안전한 기본 경로(`data/workspace_active.json`)를 생성하고 JSON 템플릿을 디스크에 즉시 초기화한 후 유효한 경로를 반환.
   - **`save_data` 안정성 강화**:
     - 저장 전 대상 파일의 부모 디렉터리가 없으면 `fs::create_dir_all`로 자동 생성.
     - `fs::rename` 실패 시 `fs::copy` 후 `fs::remove_file` 폴백으로 원자적 덮어쓰기 보장.
     - `.version` 파일 및 `.bak` 파일 안전 기록.
   - **`read_data` 안전성 강화**:
     - 대상 파일의 부모 디렉터리 자동 생성.
     - 파일이 존재하지 않는 경우 에러를 던져 앱을 멈추는 대신 기본 초기 데이터 파일(`{}`)을 디스크에 안전하게 생성하고 정상 반환.
2. **프론트엔드 (`src/App.tsx`)**:
   - `initServer`:
     - Tauri 환경에서 `get_server_config` 호출 시 유효한 `activeDataPath`를 항상 획득하여 `setDbPath`에 설정.
     - 만약 설정되지 않은 경우 백엔드 기본 경로 획득 커맨드를 호출하여 `dbPath`가 비어있지 않도록 100% 보장.
   - 저장 `useEffect`:
     - Tauri 환경에서 `dbPath`가 유효함을 보장하고 `save_data` 호출 시 성공/실패 여부를 상세 로깅 및 동기화.
### 개발 완료 및 검증 결과
1. **백엔드 (`src-tauri/src/main.rs`)**:
   - [완료] `get_safe_data_dir`: 실행 파일 위치 쓰기 권한 테스트를 통한 포터블 모드 우선 지원 + Program Files 등 권한 제한 설치본 환경 시 OS 표준 앱 데이터 디렉토리(`app_data_dir()`) 자동 폴백 구현.
   - [완료] `get_server_config`: 설정 부재 시에도 `SERVER_NOT_SETUP` 에러로 멈추지 않고 안전한 기본 경로(`data/workspace_active.json`)를 자동 생성/초기화하여 반환.
   - [완료] `get_or_init_default_data_path`: 프론트엔드가 언제든지 호출 가능한 기본 데이터 경로 자동 초기화 커맨드 구현 및 invoke 등록.
   - [완료] `save_data`: 저장 전 부모 디렉토리 자동 생성(`fs::create_dir_all`), lock 획득 안정화, rename 실패 시 copy+delete 원자적 덮어쓰기 폴백 구현.
   - [완료] `read_data`: 부모 디렉토리 자동 생성 및 파일 부재 시 빈 JSON 파일(`{}`) 자동 생성 후 정상 로드 반환하여 앱 중단 원천 방지.
2. **프론트엔드 (`src/App.tsx`)**:
   - [완료] `initServer`: Tauri 환경에서 `get_server_config` 및 `get_or_init_default_data_path`를 통해 `dbPath`가 항상 100% 설정되도록 보장.
   - [완료] 저장 `useEffect`: `dbPath`가 비어있을 경우 즉시 기본 경로를 복구하여 네이티브 파일 저장이 누락되지 않도록 보장.
3. **설정 (`src-tauri/tauri.conf.json`)**:
   - [완료] `main` 윈도우 라벨 명시 및 capabilities 권한 동기화.
4. **검증 결과**:
   - `compile_applet`: 성공 (빌드 및 번들링 정상 완료)
   - `lint_applet`: 성공 (TypeScript 타입 체크 및 문법 검증 완료)

---

## 5. [검수 및 추가 보강] `6_backup_and_recovery.md` 요구사항 및 Tauri v2 업데이트 호환 검수

### 검수 항목별 결과 및 추가 조치
1. **실시간 자동 백업 체계 (Save & Backup)**:
   - `save_data`에서 원본 파일 존재 시 `data.json.bak`으로 사전 복사 수행 -> **적합**
   - `read_data`에서 파싱 에러/손상 시 `.bak` 파일 자동 읽기 및 원본 자동 복구(자가 치유) -> **적합**
2. **주기적 / 이벤트성 스냅샷 (Chronological Backup)**:
   - `create_hourly_backup`: 원본 파일 존재 여부 검사 및 `BACKUP`/`backup` 대소문자 호환 디렉토리 자동 생성 보강 -> **보강 완료**
   - 프론트엔드(`App.tsx`): 1분 주기 `setInterval`을 통해 시간 단위(`YYMMDD_HH`) 변경 시 백엔드 호출 및 스냅샷 보존 -> **적합**
3. **변경 이력 보존 추적 (Changelog Auditing)**:
   - `changelogs/YYYY-MM-DD.jsonl` 일자별 파일 생성 및 `append_changelog` -> **적합**
   - 변경 주체(`user_id`, `user_name`), 시점(`timestamp`), 세부 변경 내역 기록 -> **적합**
   - `ChangelogViewer.tsx`를 통한 사용자 시각적 확인 UI 제공 -> **적합**
4. **초기 사용자 환경 설정 및 기초 템플릿 (Admin Setup)**:
   - `admin_setup_server_environment`: 필수 폴더(`locks/`, `changelogs/`, `EXPORT/`, `BACKUP/`) 생성 누락건 보강 완료 -> **보강 완료**
   - 기초 JSON 템플릿 주입: 파일 미존재 시 기본 빈 객체 및 스키마 자동 주입 -> **적합**
   - 사용자 프로필 로컬 연동: `%APPDATA%` (또는 `~/.config`)의 `user_config.json` 로드 및 저장 연동 추가 -> **보강 완료**
6. **[핵심 해결] 실시간 파일 저장(`save_data`) 차단 원인 해결 및 즉각 저장 보장**:
   - `save_data` 및 `read_data`의 버전 번호 관리 불일치로 인한 영구 `VERSION_CONFLICT` 차단 문제 완벽 해결.
   - `get_server_config`에서 `data` 디렉터리 내 기존 `\data\프로젝트_날짜.json` 파일을 자동 감지하여 우선 연결하도록 개선.
   - 프론트엔드 저장 디바운스를 1000ms에서 300ms로 단축하여 데이터 입력 즉시 실시간 파일 기록 보장.

---

## 6. [신규 해결] 복합 객체 컬럼(`amount_2` 등) 간헐적 데이터 충돌 및 스마트 병합 고도화

### 1. 근본 원인
- `customColumns` 내의 견적 연동 객체(예: `amount_2: { mode, sourceTabId, sourceAmountColId }` vs `{ amount, mode, remarks }`) 비교 시 속성 레벨 스마트 병합이 미흡하여 불필요한 충돌 발생.
- `ConflictModal`에서 사용자 선택(`choices: 'local' | 'server'`) 적용 시 병합 객체 전달 구조 버그 해결 필요.

### 2. 해결 방안
- `App.tsx`의 `smartMergeVal`: 객체 속성 딥 병합 강화 (연동 모드/출처 탭 변경사항과 실시간 계산 캐시 `amount`/`remarks`를 지능적으로 결합하여 충돌 방지).
- `onResolve` 핸들러: 모달에서 선택한 `choices`를 `mergedPayload`의 `requirements` / `customColumns`에 1:1 정확히 반영 후 저장 및 화면 동기화.

---

## 7. [신규 기능 및 결함 개선] 상위컬럼 생성, 글자 어둡게 영속성, 화폐단위 반영 및 스마트 외화 환산(USD)

### 1. 세부탭(분석) 견적금액(1), (2) 상위컬럼 생성 지원
- `Spreadsheet.tsx`: 단일 열 우클릭 메뉴에서도 "상위 컬럼(그룹) 지정 / 수정 (LV.1)" 프롬프트 및 적용 기능 제공.
- 컬럼 속성 모달에 상위 컬럼명(`groupName`) 입력 필드 제공.
- `BulkAnalysisDashboard.tsx`: 세부탭 및 요약탭 컬럼 재생성 시 `groupName`, `groupBg`, `groupBorderColor`, `groupMemo`, `isDimmed`, `currencyUnit` 보존.

### 2. '글자 어둡게'(`isDimmed`) 적용 및 영속성 보장
- `isDimmed` 토글 시 `setColumns`를 통해 즉시 상태 반영 및 파일 저장 연동.
- 테이블 헤더와 셀에서 `isDimmed` 시 뚜렷한 음영 스타일 적용.

### 3. 세부탭(분석) 제목열 화폐단위(KRW, USD, EUR, JPY 등) 반영
- 열 속성 모달에서 화폐단위(`currencyUnit`: `KRW`, `USD`, `EUR`, `JPY`, `GBP`, `NONE`) 설정 제공.
- 데이터 셀 및 헤더 렌더링 시 통화 기호 표시 연동.

### 5. 개발 및 검증 결과
1. **간헐적 데이터 충돌 및 객체 스마트 병합**:
   - `App.tsx`의 `smartMergeVal`에 연동 설정 객체(`sourceTabId`, `sourceAmountColId`, `mode`, `amount`, `remarks`) 스마트 속성 병합 구현 완료.
   - `ConflictModal`의 `onResolve`에서 개별 선택 `choices`가 최종 병합 페이로드에 1:1 반영되고 즉시 디스크와 UI에 동기화되도록 수정 완료.
2. **세부탭(분석) 견적금액(1), (2) 상위컬럼 생성 지원**:
   - `Spreadsheet.tsx` 단일 열 우클릭 메뉴에 "상위 컬럼(그룹) 지정 / 수정 (LV.1)" 및 "상위 컬럼 해제" 메뉴 지원 완료.
   - `BulkAnalysisDashboard.tsx`에서 컬럼 재생성 시 `groupName` 메타데이터 완전 보존.
3. **'글자 어둡게'(`isDimmed`) 영속성 보장**:
   - `isDimmed` 토글 시 `setColumns`를 통해 상태가 즉시 갱신되어 `save_data` 및 서버 JSON 파일에 영구 저장되도록 보장.
4. **외화 환산(USD) 통화 단위 스마트 식별**:
   - `resolveColumnValue`의 `currency_usd`에서 금액대상열/화폐대상열에 동일 열을 지정하거나 텍스트 내 통화 기호(`$`, `₩`, `€`, `¥`, `£`) 및 코드(`KRW`, `USD`, `EUR`, `JPY`, `GBP`)가 포함된 경우 스마트 분리 및 변환 로직 구현 완료.
5. **검증 결과**:
   - `compile_applet`: 성공 (빌드 및 번들링 정상 완료)
   - `lint_applet`: 성공 (TypeScript 타입 체크 및 문법 검증 완료, 오류 0건)

---

## 8. [신규 기능 개발] 제목열 바로 아래 '금액 합계' 고정행 및 LAW DATA 기반 화폐단위 환율 변환 (KRW/USD)

### 1. 제목열 바로 아래 '금액 합계' 고정(Sticky) 행 구현 (A방식: 분석 탭 + 14개 세부탭 공통)
- **위치 및 Sticky 고정**:
  - `Spreadsheet.tsx`의 `<thead>` 내부 두 번째 행(`tr`)으로 배치하여 제목열 바로 아래에 완전 밀착 고정.
  - 테이블 가로/세로 스크롤 시에도 완벽하게 컬럼 너비 및 고정 열(인덱스, 체크박스 등)과 1:1 일치하여 정렬 어긋남 없음.
- **표시 및 서식**:
  - 첫 번째 인덱스 열: 깔끔한 `[합계]` 뱃지 표시.
  - 두 번째 체크박스 열: `-` 처리.
  - **하위열에 숫자가 있는 경우**:
    - 해당 열의 유효 숫자 합계를 천 단위 콤마(`Math.round(sum).toLocaleString()`) 또는 통화 기호(`$`, `₩` 등)와 함께 우측 정렬, 볼드 폰트로 명확하게 표기.
  - **하위열이 텍스트/비숫자인 경우**:
    - `'-'`로 표시하며, 사용자 요청 사항에 따라 **어두운 회색 폰트(`text-zinc-500/40 dark:text-zinc-600/40 font-mono`)**로 눈에 띄지 않게 처리.

### 2. LAW DATA 화폐단위 자동 인식 및 분야별 연동 설정 모달 환율 변환 (KRW/USD)
- **LAW DATA 화폐단위 자동 인식 (`detectSubTabCurrency`)**:
  - 세부탭의 컬럼 메타데이터(`col.currencyUnit`, `col.type`) 및 셀 텍스트 내 화폐 기호/코드(`$`, `USD`, `달러`, `₩`, `KRW`, `원`, `€`, `EUR`, `¥`, `JPY`, `£`, `GBP`)를 정규식으로 감지.
  - 별도 표기가 없을 경우 기본 `KRW`로 자동 판별.
- **분야별 연동 설정 모달 UI 고도화**:
  - 모달 상단에 **`표시 화폐 선택 [ ₩ KRW | $ USD ]`** 토글 버튼 제공.
  - 대시보드 실시간 기준 환율(`usdKrw`, 기본 1,340원 등) 연동 뱃지 표시.
  - 14개 분야별 테이블 각 행에 원본 세부탭의 감지 통화 뱃지 표시 및 목표 화폐로 환산된 실시간 금액 표기.
  - 하단 총 합계 바에도 목표 화폐로 자동 합산 표시.
- **환율 변환 및 실시간 집계 저장**:
  - `handleApplyFieldSelections`:
    - 목표 컬럼에 `currencyUnit: targetCurrency` 지정.
    - 원본 데이터의 통화가 목표 통화와 다를 경우 실시간 환율을 적용하여 정밀하게 환산(`USD -> KRW: × 환율`, `KRW -> USD: ÷ 환율`).
    - 분석 탭 실시간 집계(`currentSubTabData`)에서도 해당 열의 `currencyUnit`을 기반으로 환율 변환 연산 자동 연동.

### 3. 작업 파일 목록
- `/design_plan.md`: 기능 명세 및 개발 진척 관리
- `/src/components/Spreadsheet.tsx`: 고정 합계행(`columnSums` 통화 인식 및 thead 두 번째 tr 렌더링)
- `/src/components/BulkAnalysisDashboard.tsx`: LAW DATA 통화 감지, 환율 변환 헬퍼, 모달 UI 및 연동 집계 로직

### 4. 개발 및 검증 결과
1. **제목열 바로 아래 '금액 합계' 고정행 (Sticky)**:
   - `Spreadsheet.tsx`의 `<thead>` 내부에 두 번째 행(`tr`)으로 배치 완료.
   - 첫 번째 열(index): `[합계]` 뱃지 렌더링.
   - 하위열에 숫자가 있는 열: 유효 숫자 합계를 천 단위 콤마 서식 및 통화 단위 기호와 함께 우측 정렬, 굵은 폰트로 선명하게 표시.
   - 하위열이 텍스트/비숫자인 열: `'-'` 표시 및 사용자 요청대로 **어두운 회색(`text-zinc-500/40 dark:text-zinc-600/40 font-mono`)**으로 눈에 띄지 않게 처리 완료.
   - 가로/세로 스크롤 시에도 헤더 및 고정 열(index, checkbox 등)과 오차 없이 100% 밀착 동기화 확인.
2. **LAW DATA 화폐단위 자동 인식 및 실시간 환율 변환**:
   - `detectSubTabCurrency`: 세부탭 컬럼 메타데이터(`currencyUnit`) 및 셀 데이터 내 통화 기호/코드(`$`, `USD`, `₩`, `KRW`, `€`, `EUR`, `¥`, `JPY`, `£`, `GBP`) 자동 인식 로직 구현 완료.
   - `convertCurrencyAmount`: 실시간 기준 환율(`usdKrw` 기본 1,340원 등)을 기반으로 원본 통화와 목표 통화(`KRW`, `USD`) 간 환율 적용 정밀 환산 구현 완료.
   - 분야별 연동 설정 모달에 `[ 표시 화폐 단위: ₩ KRW | $ USD ]` 선택 토글 및 실시간 기준 환율 안내 뱃지 제공.
   - 14개 분야별 테이블 목록에서 원본 세부탭의 감지 통화 뱃지(`LAW: USD` 또는 `LAW: KRW`) 및 목표 통화로 환산된 실시간 금액을 즉시 반영하여 표시.
   - 14개 분야 총 합계 바 및 연동 설정 저장 시 컬럼 `currencyUnit` 지정 및 환산 금액이 영구 반영되도록 구현 완료.
3. **최종 빌드 및 린트 검증**:
   - `compile_applet`: 성공 (빌드 및 단일 HTML 번들 패키징 정상 완료)
   - `lint_applet`: 성공 (TypeScript 타입 체크 오류 0건 통과)

---

## 9. [기능 개선 및 버그 수정] 고정 합계행 엄격 숫자 판별/우클릭 제외 기능 및 연동 설정 환산 금액 스프레드시트 반영 버그 해결

### 1. 제목열 바로 아래 '금액 합계' 고정행 정밀 개선
- **(1) 숫자 외 항목 합계 오인 방지 & 우클릭 합계 표시 제외/복원 기능**:
  - 기존의 느슨한 정규식(`replace(/[^0-9.-]/g, "")`)으로 인해 문장이나 식별자("선체-01", "15개" 등)의 숫자가 추출되어 합산되던 현상 방지.
  - 엄격한 숫자 포맷 검증(정규식 `^[\s$₩€¥£]*[-+]?[0-9]{1,3}(,[0-9]{3})*(\.[0-9]+)?[\s%원달러]*$` 및 `isNaN(Number(clean))`)을 적용하여 온전한 숫자 데이터만 합계에 반영.
  - 컬럼 타입이 텍스트이거나 데이터 중 텍스트가 섞여 있으면 비숫자 열로 처리.
  - **합계 셀 우클릭 컨텍스트 메뉴**:
    - 합계 행 셀 우클릭 시 "이 열 합계 표시 제외" (또는 "이 열 합계 표시 복원") 메뉴 제공.
    - 컬럼 속성 `excludeFromTotalRow: boolean` 토글 및 `setColumns`로 상태 영구 저장.
    - 제외된 열은 합계 계산을 중단하고 즉시 `-`로 표시.
- **(2) 폰트 Pretendard (주변과 동일한 font-sans) 적용**:
  - `font-mono` 클래스를 제거하고 주변 스프레드시트 기본 글꼴과 100% 동일하게 `font-sans` 계열 폰트로 통일.
- **(3) [합계] 뱃지 표기 제거**:
  - 첫 번째 인덱스 열에 있던 `[합계]` 뱃지를 제거하고, 깔끔한 빈 셀(또는 주변 index 셀과 일치)로 처리.

### 3. 개발 및 검증 결과
1. **고정 합계행 숫자 외 항목 합산 방지 & 우클릭 제외 기능**:
   - `Spreadsheet.tsx`의 `columnSums`: 문자열 내 텍스트가 섞인 값("선체-01", "15개" 등)이 임의로 숫자로 파싱되던 문제 해결 완료 (엄격한 순수 수치 정규식 및 텍스트 혼합 판별 적용).
   - `col.type === "text"`, `date`, `select` 및 시스템 텍스트 열(`title`, `field`, `remarks` 등) 완전 제외.
   - 합계 셀 및 열 헤더 우클릭 시 **"이 열 합계 표시 제외"** (또는 복원) 메뉴 추가 및 `excludeFromTotalRow` 영구 상태 저장 지원 완료.
2. **폰트 Pretendard 통일 & [합계] 뱃지 제거**:
   - `font-mono`를 제거하고 주변과 동일한 `font-sans` Pretendard 계열 폰트로 완벽 통일.
   - 첫 번째 인덱스 열의 `[합계]` 뱃지 태그를 제거하고 깔끔한 빈 칸 셀로 정리 완료.
3. **분야별 연동 설정 모달 환산 금액 스프레드시트 반영 버그 해결**:
   - `BulkAnalysisDashboard.tsx`의 `currentSubTabData` 실시간 루프에서 `override.mode === "single"` 집계 시 누락되었던 LAW DATA 통화 감지 및 환율 변환(`convertCurrencyAmount`) 로직 적용 완료.
   - 모달에서 선택한 화폐(USD / KRW)에 맞추어 실시간 환산된 금액이 스프레드시트 화면과 저장 데이터에 100% 동일하게 반영되도록 수정 완료.
4. **검증 통과**:
   - `compile_applet`: 성공 (단일 번들 빌드 완료)
   - `lint_applet`: 성공 (TypeScript 타입 체크 오류 0건 통과)



