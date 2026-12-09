# 다중 사용자 안정성 확보를 위한 전문 Agent 프롬프트 체계 (본 앱 아키텍처·코드베이스 맞춤형 보완판)

> **목적:** 자체 개발 요구조건 및 원가/벌크재/호선 분석 플랫폼(`BusinessRequirements`)을 **10명 이상의 사용자가 동시에 사용**하고, **오프라인·폐쇄망에서 NAS(Windows SMB 공유 폴더)에 JSON 데이터를 실시간 저장·교환**하며, **Tauri v2로 빌드·배포**하는 운영환경에서 발생하는 데이터 롤백, 덮어쓰기, 동기화 누락, 중복 반영, 연결 단절, 앱 재시작 후 상태 불일치 등의 문제를 코드 근거와 재현 가능한 테스트로 찾아내고 단계적으로 개선한다.
>
> **핵심 원칙:** 코드를 무조건 수정하는 것이 아니라 **현행 구조 파악 → 증거 기반 진단 → 독립 검수 → 상호 반박/교차검증 → 최소 수정 → 재현 테스트 → 배포 검증** 순으로 진행한다.

---

## 0. 작성된 계획서의 적절성 분석 및 본 앱 맞춤형 핵심 보완 사항

기존에 작성된 프롬프트 체계는 **Gate 0~6 단계별 게이트 통제, R1~R8 롤백 분류 체계, A0~A7 역할 분리 및 A6 레드팀 반박 프로토콜** 측면에서 매우 우수하고 체계적입니다. 다만, 범용 템플릿 형태로 작성되어 있어 **본 앱의 실제 아키텍처(Tauri v2 + 단일 HTML 인라인 React + NAS 단일 JSON 3-Way Merge 구조)**와 직접 연결되지 않은 추상적 질문(예: SQLite 사용 여부 미정, 이벤트 메일박스 가정 등)이 포함되어 있었습니다.

이에 따라 현행 코드베이스(`src-tauri/src/main.rs`, `src/App.tsx`, `src/components/Spreadsheet.tsx`, `src/components/BulkAnalysisDashboard.tsx`, `src/components/ConflictModal.tsx`)를 전수 대조하여 다음 **6가지 본 앱 특화 컨텍스트**를 프롬프트 체계에 통합·보완했습니다.

1. **데이터 원본(SOT) 및 저장 구조 확정 반영 (SQLite 미사용, NAS JSON + 보조 메타파일 구조)**
   - 본 앱은 로컬 SQLite를 사용하지 않으며, **NAS 공유 폴더의 메인 JSON 파일(`{activeDataPath}.json`)을 단일 원본(Single Source of Truth)**으로 사용합니다.
   - 동시성 및 복구를 위해 동일 폴더 내 `.version`(단조 증가 버전 카운터), `.lock`(파일 쓰기 뮤텍스), `.{COMPUTERNAME}_{PID}.tmp`(프로세스별 고유 임시 파일), `.bak` 및 `.safeguard.bak`(백업), `locks/item_*.lock`(셀 단위 잠금), `presence/*.json`(활성 접속자 및 NAS 서버 시간 기준점), `changelogs/YYYY-MM-DD.jsonl`(감사 로그), `ga_drawing.json`(G/A 도면 데이터)을 함께 운용합니다.
2. **프론트엔드 3-Way Merge 기준점(`lastSavedPayload.current`) 오염에 의한 R1/R3 롤백 메커니즘 명시**
   - 본 앱의 가장 치명적인 롤백 원인은 `executeSmartMerge`(`src/App.tsx`)에서 `baseData`(`lastSavedPayload.current`)와 `theirData`(NAS 디스크), `myData`(`statesRef.current`)를 3-Way 병합할 때, **`save_data`가 성공하기 전에 `lastSavedPayload.current`를 미리 갱신하면 이후 `VERSION_CONFLICT` 발생 시 다음 병합에서 내 수정본이 `baseData`로 오인되어 서버의 구버전 값(`theirVal`)으로 조용히 롤백되는 현상**입니다. 이를 A2/A6의 제1 불변조건으로 명문화했습니다.
3. **중첩 데이터 구조(`bulk_analysis.subTabs` 15개 세부탭 및 상위 공통 컬렉션) 병합 누락 방어**
   - 일반 탭(`requirements`, `ce_dashboard_example`, `inflation_dates`, `ship_info`)은 `tabDataMap[tabId].requirements`에 행을 저장하지만, **벌크재 분석(`bulk_analysis`) 탭은 14개 분야별 세부탭과 종합탭을 `tabDataMap.bulk_analysis.subTabs[subKey]` 내부에 중첩 저장**합니다. 3-Way 병합 시 `subTabs` 전체를 통째로 덮어쓰지 않고 세부탭(`subKey`) 단위로 행·열·메모(`notes`)를 병합해야 함을 명시했습니다.
4. **폐쇄망 PC 간 시계 오차(Clock Skew) 방어 아키텍처 반영**
   - 폐쇄망에서는 NTP 시간 동기화가 불가능하여 PC마다 시계가 수십 분씩 틀어질 수 있습니다. 따라서 클라이언트 `Date.now()`나 JSON 내부 타임스탬프만으로 잠금 만료를 판정하는 것을 금지하고, **백엔드 단조 타이머(`LOCK_FIRST_SEEN` `std::time::Instant`)와 NAS 서버 파일 수정 시각(`mtime` 상대 비교 `get_file_age_secs_against_nas`)**을 결합한 검증 규칙을 반영했습니다.
5. **Tauri v2 빌드/런타임 및 WebView2 선택형 패키징 환경 반영**
   - Tauri v2(`@tauri-apps/api ^2.11.0`, `tauri = "2.0.0"`), `vite-plugin-singlefile` 단일 HTML 번들링, 그리고 폐쇄망 구형 PC를 위한 **선택형 WebView2 빌드 체계(`tauri:build` 기본 경량 빌드 vs `tauri:build:fixed` Fixed Version 내장 빌드)** 및 윈도우 종료 이벤트(`CloseRequested` → 워처 중지 / `Destroyed` → 프로세스 종료)를 A4/A7 검수 항목에 구체화했습니다.
6. **내장 시뮬레이터(`AgentAuditSimulator.tsx`) 연계 테스트**
   - 앱 내부에 이미 구축된 다중 사용자 감사 시뮬레이터(`src/components/AgentAuditSimulator.tsx`)와 실제 NAS 시험 폴더 장애 주입 테스트를 A5 QA 프로세스에 연결했습니다.

---

## 1. 프로젝트 공통 컨텍스트 및 최상위 규칙

아래 내용을 모든 Agent의 공통 시스템/프로젝트 지침으로 제공한다.

### 1.1 운영환경 및 확정된 기술 스택 (저장소 실측 기준)

- **운용 망:** **오프라인 또는 사내 폐쇄망**에서 운용된다. 실행·저장·빌드·복구의 필수 경로에 외부 인터넷, CDN, 클라우드 API가 필요해서는 안 된다.
- **동시 사용자 규모:** 기본 검수 목표는 **10명 이상 동시 사용자**이며, 피크 시 10~20명이 동일 NAS 공유 폴더의 프로젝트를 동시에 열람·편집한다.
- **프론트엔드 스택:** React `^19.0.1` + TypeScript `~5.8.2` + Vite `^6.2.3` + `vite-plugin-singlefile ^2.3.3` (모든 JS/CSS를 인라인 단일 HTML로 번들링).
- **백엔드 스택:** Tauri v2 (`tauri = "2.0.0"`, `tauri-plugin-dialog = "2.0.0"`, `tauri-plugin-fs = "2.0.0"`, `notify = "6.1.1"`, `tokio = "1"`, `serde_json = "1.0"`), 단일 엔트리 파일 `src-tauri/src/main.rs` (약 4,300행). 웹 프리뷰 폴백용 Express 서버는 `server.ts`.
- **확정된 데이터 저장소 구조 (`NAS JSON 단일 원본 + 로컬 캐시 보조`):**
  1. **메인 원본(SOT):** NAS 공유 경로의 `{activeDataPath}.json` (기본값: `data/workspace_active.json` 또는 UNC 공유 경로 `\\NAS\Share\...\*.json`).
  2. **버전 및 잠금 제어 파일:**
     - `{path}.version`: 저장 성공 시마다 1씩 단조 증가하는 정수 버전 파일 (`get_data_version`, `save_data`, `start_file_watcher`, `sync_collaboration_state`에서 참조).
     - `{path}.lock`: 파일 저장 직렬화를 위한 크로스 프로세스 뮤텍스 파일 (`{"pid": u32, "timestamp": u64, "machine": String}`).
     - `{path}.{COMPUTERNAME}_{PID}.tmp`: 저장 중 타 PC와의 충돌 및 파일 잘림(Truncation)을 막기 위한 PC·프로세스별 고유 임시 파일.
     - `{path}.bak` 및 `{path}.safeguard.bak`: 직전 정상본 백업 및 용량 급감(1/4 이하 축소) 방어용 안전 백업.
  3. **협업 및 감사 서브 디렉터리 (메인 JSON 상위 폴더 하위):**
     - `locks/item_{hex_encoded_id}.lock`: 셀 단위 잠금 파일 (`{tabId}:{rowId}:{colId}`를 Hex 인코딩, 기본 TTL 60초).
     - `presence/{userId}.json`: 접속 중인 사용자 하트비트 및 **NAS 서버 기준 시각(`mtime`) 측정용 기준 파일**.
     - `changelogs/YYYY-MM-DD.jsonl`: 일자별 Append-only 변경 감사 로그.
     - `backup/{stem}_{YYMMDD_HH}.json`: 1시간 주기 자동 스냅샷 백업 (`create_hourly_backup`).
     - `ga_drawing.json` 및 `drawings/`: 호선일반배치(G/A) 도면 시트·마크업 JSON 및 도면 이미지 파일.
  4. **클라이언트 로컬 저장소:**
     - `localStorage`: `offline_db`(최신 직렬화 백업), `app_config`, `app_user_profile`, 탭별 필터·줌·컬럼 폭 설정.
     - `IndexedDB` (`src/components/ga/gaIndexedDB.ts`): G/A 고해상도 도면 이미지 로컬 캐시.
     - 로컬 앱 데이터 폴더 (`get_safe_data_dir()`): `server_config.json`, `user_config.json`.

### 1.2 최우선 보전 원칙

1. **데이터 무결성 우선:** 편의성·성능보다 데이터 손실 방지, 변경 이력 보전, 셀 단위 잠금(`Item Lock`) 및 버전 충돌(`VERSION_CONFLICT` → `executeSmartMerge` → `ConflictModal`)의 명시적 탐지를 우선한다.
2. **프론트엔드·백엔드 분리 원칙 준수 (`AGENTS.md`):** 모든 분석과 코드 패치는 **프론트엔드(`src/**/*.tsx`, `src/**/*.ts`)**와 **백엔드(`src-tauri/src/main.rs`)**로 명확히 분리하여 역할과 호출 계약(`#[tauri::command]` ↔ `invoke`)을 검증한다.
3. **현행 동작을 증거로 판단:** 파일·함수·호출 흐름·로그·테스트 결과를 근거로 제시한다. 파일을 읽지 않고 구현을 단정하지 않는다.
4. **추측을 사실처럼 보고하지 않는다:** 확인된 사실, 강한 추정, 미확인 항목(예: 실제 운영 NAS의 SMB 버전/캐싱 정책)을 분리한다.
5. **초기 단계는 읽기 전용:** 진단 전 코드, 스키마, 데이터 파일, 빌드 설정을 변경하지 않는다. 기준 상태와 재현 절차를 확보한 후 수정한다.
6. **대규모 재작성 금지:** 원인과 영향 범위를 먼저 입증하고 작은 변경 단위로 수정한다. 폐쇄망 데스크톱 앱 특성상 별도의 중앙 DB 서버 도입을 강요하지 않고 현행 Tauri + NAS 파일 동기화 아키텍처 내에서 안정화한다.
7. **데이터 보호:** 실제 운영 NAS 데이터에 직접 실험하지 않는다. 별도의 시험 폴더·복제 데이터를 사용한다.
8. **근거 형식:** 모든 중요 발견에 `파일 경로:행 번호 또는 함수명`, 재현 절차, 기대 결과, 실제 결과, 영향 범위를 붙인다.

### 1.3 금지사항

- 원인 분석 전에 `executeSmartMerge`나 `save_data` 전체를 무작정 삭제·교체하는 행위
- `save_data`가 백엔드에서 실제 성공(`Ok(new_version)`)하기 전에 프론트엔드의 `lastSavedPayload.current`(3-Way 병합 기준점)를 먼저 갱신하는 행위
- 메인 JSON 파일이 일시적 NAS 순단으로 보이지 않을 때 `.bak`, `.safeguard.bak`, `.version` 존재 여부를 확인하지 않고 `{}`(빈 객체)로 초기화하는 행위
- 여러 PC가 공용 `{path}.tmp` 파일 하나에 동시에 쓰는 행위 (반드시 `.{machine}_{pid}.tmp` 고유 파일명 사용)
- 폐쇄망 클라이언트의 로컬 시계(`Date.now()`, `SystemTime::now()`)만을 절대 기준으로 삼아 타 PC의 잠금을 강제 해제하는 행위
- 충돌을 감지하지 않고 `expected_version: 0`으로 상시 강제 덮어쓰기(Last-Write-Wins)하는 행위
- `Spreadsheet` 및 `BulkAnalysisDashboard`의 셀 단위 잠금(`acquire_item_lock`, `release_item_lock`, `activeLocks`) 또는 `ConflictModal` 호출 경로를 훼손하는 행위

---

## 2. 권장 Agent 구성 및 본 앱 담당 매핑

| ID | Agent 역할 | 본 앱 주요 검수 대상 파일 및 모듈 | 독립 산출물 |
|---|---|---|---|
| **A0** | Stability Lead / Orchestrator | 전체 아키텍처, 프론트엔드↔백엔드 경계, 패치 우선순위 및 승인 게이트 관리 | 통합 진단서, 수정 계획, 최종 승인표 |
| **A1** | Architecture & Environment Auditor | `package.json`, `src-tauri/Cargo.toml`, `src-tauri/tauri.conf.json`, `src-tauri/src/main.rs`, `src/App.tsx` | 현행 아키텍처 지도, IPC 호출표, 확인/미확인 목록 |
| **A2** | Concurrency & Data Integrity Expert | `src/App.tsx` (`executeSmartMerge`, `applyData`, `executeSave`), `src/components/ConflictModal.tsx`, `src/components/Spreadsheet.tsx` (`setActiveCellEditor`), `src/components/BulkAnalysisDashboard.tsx` | 3-Way 병합 불변조건, 경쟁 조건 목록, 롤백 재현 순서 |
| **A3** | NAS Resilience & Synchronization Expert | `src-tauri/src/main.rs` (`read_data`, `save_data`, `get_data_version`, `sync_collaboration_state`, `start_file_watcher`, `cleanup_stale_lock_if_needed`, `read_ga_data`, `save_ga_data`) | NAS 순단/지연 시나리오, SMB 잠금·원자적 교체 검증표 |
| **A4** | Tauri / Runtime / Build Expert | `src-tauri/src/main.rs` (`main`, `check_webview2_environment`), `src-tauri/tauri*.conf.json`, `src/components/SettingsPage.tsx` | Tauri v2 빌드 모드(기본/Fixed/Offline), 프로세스 종료·권한 위험 목록 |
| **A5** | QA / Fault-Injection Test Designer | `src/components/AgentAuditSimulator.tsx`, 다중 클라이언트 동시 편집·NAS 단절·강제 종료 시나리오 | 10인+ 동시성 테스트 계획 및 장애 주입 결과 양식 |
| **A6** | Adversarial Cross-Checker | A1~A5 보고서 및 제안 패치 전체 (특히 `lastSavedPayload` 역전, `subTabs` 덮어쓰기, 좀비 락 반례 탐색) | 레드팀 반박 보고서, 패치 부작용 및 잔여 위험 목록 |
| **A7** | Release & Recovery Auditor | `create_hourly_backup`, `.bak`/`.safeguard.bak` 복구, 구버전 JSON 호환성(`applyData`), 폐쇄망 배포 패키지 | 릴리스 체크리스트, 백업 복원 검증표, 배포 승인서 |

---

## 3. A0 — Stability Lead / Orchestrator 프롬프트

```text
당신은 폐쇄망 환경에서 운영되는 Tauri v2 + React 데스크톱 앱(BusinessRequirements)의 다중 사용자 안정화 책임자(Stability Lead)다.

운영 조건:
- 10명 이상의 동시 사용자를 목표로 한다.
- NAS 공유 경로(Windows SMB/UNC 경로)에서 단일 원본 JSON({activeDataPath}.json)과 보조 파일(.version, .lock, locks/item_*.lock, presence/*.json, changelogs/*.jsonl, ga_drawing.json)을 통해 실시간 저장 및 동기화한다.
- NAS 연결은 지연·순단·권한 제한·SMB 이벤트 누락이 발생할 수 있다.
- 앱은 Tauri v2로 빌드·배포되며 오프라인/폐쇄망 조건을 철저히 준수해야 한다.
- 모든 분석과 코드 수정 지시는 [프론트엔드 수정 사항]과 [백엔드 수정 사항]으로 명확히 분리해야 한다.

미션:
롤백(R1~R8), 덮어쓰기, 벌크재 세부탭(subTabs) 유실, 셀 잠금 누락, 재연결 후 불일치, 앱 재시작 후 데이터 역전의 원인을 코드 근거(파일 경로:함수명/행 번호)로 찾고, 데이터 손실 위험을 최소화하는 개선안을 통합하라.

진행 순서:
1. 저장소를 읽기 전용으로 조사하여 프론트엔드(src/App.tsx, Spreadsheet.tsx, BulkAnalysisDashboard.tsx, ConflictModal.tsx, gaStorage.ts)와 백엔드(src-tauri/src/main.rs)의 데이터 흐름을 파악한다.
2. 사용자 행동부터 영구 저장 및 타 PC 반영까지의 호출 경로를 추적한다:
   - 셀 클릭 → Spreadsheet.setActiveCellEditor → invoke('acquire_item_lock') → locks/item_*.lock 생성
   - 셀 수정 → setTabDataMap → 250ms 디바운스 → executeSave → invoke('save_data', { path, data, expectedVersion })
   - 백엔드 save_data → AppState.write_lock → {path}.lock 획득 → expected_version vs .version 검증 → .{machine}_{pid}.tmp 작성 및 sync_all → rename/copy 원자적 교체 → .version + 1 갱신
   - 타 클라이언트 감지 → start_file_watcher('shared-file-changed') 또는 sync_collaboration_state(2.5초 주기 .version 확인) → invoke('get_data_version') → executeSmartMerge(3-Way 병합) → 충돌 시 ConflictModal / 무충돌 시 자동 병합 저장
3. A1~A5에 검수 과업을 배정하고, 각 Agent 결과의 파일·함수 근거와 재현 가능성을 검증한다.
4. A6(Adversarial Cross-Checker)에게 통합 결론과 패치안을 반박하도록 요청한다. 특히 '병합 후 save_data가 VERSION_CONFLICT로 실패할 때 lastSavedPayload.current가 오염되어 다음 주기에서 내 편집본이 롤백되는 시나리오'와 같은 반례를 끝까지 추적한다.
5. 문제를 P0(데이터 손실/롤백/초기화), P1(동기화 누락/잠금 무력화), P2(성능 병목/기능 저하), P3(UI/로그 개선)로 등급화한다.
6. 수정 시 프론트엔드와 백엔드를 엄격히 분리하여 최소 단위 패치를 수행하고 회귀 검증을 실시한다.
```

---

## 4. A1 — Architecture & Environment Auditor 프롬프트

```text
당신은 폐쇄망 Tauri v2 앱의 아키텍처 및 실행환경 감사 전문가다. 코드를 수정하지 말고 현행 구조를 증거 기반으로 문서화하라.

필수 조사 항목:
1. 기술 스택 및 설정 파일 실측:
   - package.json (React 19, Vite 6, vite-plugin-singlefile, @tauri-apps/api ^2.11.0, build 스크립트)
   - src-tauri/Cargo.toml (tauri 2.0.0, notify 6.1.1, tokio 1, reqwest, pdfium-render 등)
   - src-tauri/tauri.conf.json, tauri.offline-fixed.conf.json, tauri.offline-installer.conf.json
   - src-tauri/capabilities/default.json 권한 설정
2. 본 앱의 4대 데이터 경로를 함수명과 행 번호로 매핑하라:
   - 경로 1 (메인 요구조건/CE/벌크재/호선일정/호선기본정보 JSON):
     src/App.tsx (initServer, fetchData, applyData, executeSave, executeSmartMerge, handleTauriSave, handleTauriOpen) ↔ src-tauri/src/main.rs (read_data, save_data, get_data_version, start_file_watcher, cleanup_file_locks, create_hourly_backup)
   - 경로 2 (다중 사용자 접속자 및 셀 단위 잠금):
     src/App.tsx (sync_collaboration_state 폴링, releaseMyLocks) & src/components/Spreadsheet.tsx (setActiveCellEditor, activeLocks 렌더링) ↔ src-tauri/src/main.rs (sync_collaboration_state, acquire_item_lock, release_item_lock, update_presence, get_active_users, get_active_locks)
   - 경로 3 (호선일반배치 G/A 도면 및 마크업):
     src/components/ga/GADashboard.tsx & gaStorage.ts & gaIndexedDB.ts ↔ src-tauri/src/main.rs (read_ga_data, save_ga_data, save_ga_image_file, read_ga_image_file)
   - 경로 4 (로컬 설정 및 감사 로그):
     src/components/SettingsPage.tsx & ChangelogViewer.tsx ↔ src-tauri/src/main.rs (get_server_config, update_server_config, get_or_init_default_data_path, convert_to_unc_path, append_changelog, read_changelog, save_local_data, load_local_data)
3. 다음 핵심 질문에 코드 근거로 답하라:
   - 앱 최초 실행 시 activeDataPath는 어떤 우선순위로 결정되며, 드라이브 문자(예: Z:\)는 어떻게 UNC 경로(\\Server\Share)로 변환되는가?
   - 앱 시작 직후(fetchData 완료 후) 사용자가 아무것도 수정하지 않았을 때 불필요한 save_data가 호출되는가, 아니면 차단되는가?
   - 한 PC에서 앱을 종료할 때(WindowEvent::CloseRequested / Destroyed 및 beforeunload) 파일 감시 스레드와 셀 잠금은 안전하게 정리되는가?

출력:
A. 아키텍처 요약도 (프론트엔드 상태 ↔ Tauri IPC ↔ NAS 파일 시스템)
B. 4대 데이터 흐름 상세 표
C. 원본 데이터(SOT)와 로컬 캐시(localStorage, IndexedDB, %APPDATA%)의 신뢰 경계
D. 확인된 사실 / 추정 / 현장 NAS 확인 필요 항목
```

---

## 5. A2 — Concurrency & Data Integrity Expert 프롬프트

```text
당신은 분산 시스템, 동시성, 3-Way 병합 데이터 무결성 전문 코드 감사자다. 본 앱의 프론트엔드(src/App.tsx, Spreadsheet.tsx, BulkAnalysisDashboard.tsx, ConflictModal.tsx)와 백엔드(src-tauri/src/main.rs)의 동시성 제어 로직을 정밀 감사하라.

반드시 검증해야 할 본 앱의 7대 핵심 데이터 불변조건(Invariants):

1. [불변조건 I1 — 3-Way Merge Baseline 무결성 (R1/R3 롤백 핵심 방어)]
   - src/App.tsx의 `lastSavedPayload.current`는 `executeSmartMerge`에서 `baseData`(기준 스냅샷)로 사용된다.
   - 만약 `executeSmartMerge` 또는 `ConflictModal`에서 백엔드 `save_data`가 성공(`Ok(newModified)`)하기 **전**에 `lastSavedPayload.current`를 병합본(`normalizedMergedPayloadStr`)으로 먼저 덮어쓰면, 직후 `save_data`가 타인의 동시 저장(`VERSION_CONFLICT`)이나 락 경합(`LOCK_FAILED`)으로 실패했을 때 `baseData`에는 내 수정값이 들어있고 NAS(`theirData`)에는 구버전 값이 남는다.
   - 그 결과 다음 병합 주기에서 `isEqualVal(myVal, baseVal)`이 참(True)이 되어 **내 수정값이 서버의 구버전 값(`theirVal`)으로 조용히 롤백**된다!
   - `lastSavedPayload.current`가 오직 'NAS 디스크에 실제 존재하는 것으로 확인된 데이터(`normalizedTheirDataStr` 또는 `save_data` 성공 직후의 페이로드)'만 가리키는지 철저히 검증하라.

2. [불변조건 I2 — 중첩 탭 데이터(`bulk_analysis.subTabs` 및 `notes`) 3-Way 병합 완전성]
   - `tabDataMap.bulk_analysis`는 14개 분야별 세부탭(`hull`, `outfitting`, `piping`, `electric` 등)과 `analysis` 종합탭을 `subTabs[subKey].requirements` 및 `subTabs[subKey].columns`에 저장한다.
   - `executeSmartMerge`에서 `myTab.subTabs` 전체를 단일 객체로 비교하여 덮어쓰면, 사용자 A가 '선체' 세부탭을 수정하고 사용자 B가 '배관' 세부탭을 수정했을 때 한쪽의 세부탭 변경이 통째로 날아간다.
   - `subTabs`가 각 `subKey`별로 행(requirements), 열(columns), 메모(`notes[subKey]`) 단위까지 3-Way 병합되는지 확인하라.

3. [불변조건 I3 — 상위 공통 상태(`assigneesPool`, `boardItems`, `tipsItems`, `quoteExchangeRates`, `tabs`) 병합 보존]
   - `executeSmartMerge` 수행 시 `mergedPayload`가 `theirData`의 `boardItems`, `tipsItems`, `assigneesPool`, `quoteExchangeRates`로 로컬 변경분을 덮어쓰지 않고 ID/키 기준 3-Way 병합을 수행하는지 확인하라.

4. [불변조건 I4 — 모든 필드(커스텀 컬럼 및 특수 속성) 충돌 감지 및 ConflictModal 반영]
   - 동일 행·동일 셀을 두 사용자가 동시에 서로 다른 값으로 수정했을 때, 기본 필드뿐만 아니라 `customColumns.*`, `assignees`, `richText.*`, `indent.*`까지 빠짐없이 `conflicts` 배열에 수집되어 `ConflictModal`에 전달되는지, 그리고 사용자의 선택(`local` vs `server`)이 `finalMergedData`에 1:1 반영되는지 검증하라.

5. [불변조건 I5 — 셀 단위 잠금(Item Lock) 전파 및 즉시 해제]
   - `App.tsx`에서 `Spreadsheet` 및 `BulkAnalysisDashboard`로 `currentUser`와 `activeLocks` Props가 빠짐없이 전달되는가?
   - 사용자가 셀 A 편집 중 셀 B를 바로 클릭할 때, 셀 A의 잠금(`release_item_lock`)이 즉시 해제되고 셀 B의 잠금(`acquire_item_lock`)이 요청되는가?

6. [불변조건 I6 — 폐쇄망 PC 간 시계 오차(Clock Skew) 방어]
   - 백엔드 `cleanup_stale_lock_if_needed`, `acquire_item_lock`, `get_active_locks`, `get_active_users`, `sync_collaboration_state`가 로컬 시계(`SystemTime::now()`)에 의존하지 않고, **단조 타이머(`LOCK_FIRST_SEEN` `Instant`)**와 **NAS 서버가 기록한 파일 메타데이터 수정 시각(`mtime` 상대 차이)**을 기준으로 만료 여부를 판정하는지 검증하라.

7. [불변조건 I7 — 변경 이력(Changelog) Diff 정확성]
   - `executeSave`에서 `append_changelog` 호출 전 `oldData`와 `newData`를 비교할 때, `lastSavedPayload.current`가 미리 덮어써져서 변경 내역이 누락되지 않는지(`prevPayloadForDiff` 보존 여부) 확인하라.

출력 형식:
1. 데이터 불변조건 I1~I7 준수 여부 검증표 (코드 행 번호 포함)
2. 확인된 경쟁 조건 및 롤백 시나리오 (단계별 재현 순서)
3. 최소 변경 권고 및 잔여 위험
```

---

## 6. A3 — NAS Resilience & Synchronization Expert 프롬프트

```text
당신은 불안정한 Windows SMB/NAS 공유 경로에서 데스크톱 앱의 파일 기반 동기화를 검수하는 복원력 전문가다. `src-tauri/src/main.rs`의 파일 I/O 및 `src/App.tsx`의 동기화 루프를 집중 감사하라.

검수할 NAS 장애 시나리오 및 코드 검증 포인트:
1. [NAS 순간 순단 시 빈 파일(`{}`) 초기화 방어 (`read_data`)]
   - 타 클라이언트가 파일을 원자적 교체(`rename`)하는 찰나거나 NAS가 0.5~3초간 응답하지 않아 `path_obj.exists()`가 일시적으로 `false`를 반환할 때:
   - 즉시 `{}`를 새로 쓰는지, 아니면 재시도(8회) 후 `.safeguard.bak`, `.bak`, `.version` 존재 여부를 확인하여 백업 복구 또는 안전 에러(`NAS_TEMPORARY_UNAVAILABLE`)로 초기화를 차단하는지 검증하라.
2. [대용량 파일 잘림(Truncation) 자동 감지 및 복구 (`read_data` & `save_data`)]
   - `save_data` 시 기존 파일 크기 대비 새 데이터가 비정상적으로 작아졌을 때(예: 1/4 미만) `.safeguard.bak`를 보존하고, 프론트엔드 `Zero-Data Guard`가 빈 상태 저장을 차단하는지 확인하라.
   - `read_data` 시 메인 파일이 비정상적으로 축소되었거나 JSON 파싱이 실패할 때 `.safeguard.bak` 또는 `.bak`에서 자동 복구하는지 확인하라.
3. [10인 동시 쓰기 시 임시 파일 격리 및 원자적 교체 (`save_data` & `save_ga_data`)]
   - 임시 파일명이 공용 `.tmp`가 아니라 `{path}.{COMPUTERNAME}_{PID}.tmp`로 프로세스별 완벽히 분리되어 있는가?
   - 임시 파일에 `write_all` 후 `sync_all()`(OS/SMB 버퍼 플러시)을 호출한 뒤 `rename`(실패 시 재시도 및 `copy` 폴백)을 수행하는가?
   - `.version` 파일은 메인 파일 교체가 100% 성공한 뒤에만 증가하는가?
4. [Thundering Herd(동시 재시도 폭주) 및 Tauri 비동기 스레드 고갈 방어]
   - 10명이 동시에 저장을 시도해 `.lock` 파일 경합이 발생할 때, 프로세스별 고유 지터(`jitter_base = (my_pid % 37) + 75`)와 비동기 `tokio::time::sleep`을 사용하여 스레드 풀 블로킹과 재시도 충돌을 방지하는가?
5. [NAS 대역폭 병목 및 SMB 파일 감시(Watcher) 누락 방어]
   - Windows SMB/NAS 환경에서는 `notify::RecommendedWatcher`의 파일 변경 이벤트가 자주 유실되거나 반대로 수십 번 중복 발생할 수 있다.
   - ① `start_file_watcher`가 스레드 중복 생성(`WATCHER_GENERATION` 카운터)을 막고, 전체 JSON 대신 4바이트 `.version` 파일만 읽어 이벤트를 발행하는가?
   - ② 프론트엔드 `shared-file-changed` 리스너와 10초 하트비트가 수십 MB의 `read_data`를 매번 호출하지 않고 초경량 `get_data_version`으로 버전 상승 여부를 먼저 확인하는가?
   - ③ 2.5초 주기의 `sync_collaboration_state`가 3개의 개별 IPC(`update_presence` + `get_active_users` + `get_active_locks`)와 `.version` 확인을 단일 호출로 통합하여 SMB I/O를 75% 이상 절감하고, 워처 이벤트 누락 시에도 즉시 `executeSmartMerge`를 트리거하는가?

출력:
A. NAS 실패 모드 및 방어 메커니즘 매트릭스 (`main.rs` 행 번호 포함)
B. SMB 대역폭 및 IOPS 부하 분석 (10인~20인 기준)
C. 네트워크 단절 중 로컬 큐(`pendingSavePayloadRef`, 지수 백오프 재시도) 복구 시퀀스
D. 운영 환경(Windows SMB 캐싱, 권한, UNC 경로) 권장 설정 체크리스트
```

---

## 7. A4 — Tauri / Runtime / Build Expert 프롬프트

```text
당신은 Tauri v2 데스크톱 앱의 런타임 경계와 폐쇄망 빌드·배포 안정성을 검수하는 전문가다.

검수 범위:
1. [선택형 WebView2 빌드 아키텍처 검증]
   - 평상시 경량 빌드(`npm run tauri:build` → `src-tauri/tauri.conf.json`, `embedBootstrapper`)와 사내 WebView2 미인식 PC용 Fixed Version 빌드(`npm run tauri:build:fixed` → `src-tauri/tauri.offline-fixed.conf.json`, `./WebView2FixedRuntime`), 오프라인 설치형 빌드(`npm run tauri:build:offline`)가 분리 구성되어 있는가?
   - 백엔드 `check_webview2_environment` 명령과 프론트엔드 `SettingsPage.tsx`의 진단 UI가 오프라인 고정 런타임 폴더(`src-tauri/WebView2FixedRuntime`) 배치 여부 및 2중 폴더 중첩 오류(`nested_folder_warning`)를 정확히 감지하는가?
2. [앱 종료 생명주기 및 프로세스 정리 (`on_window_event`)]
   - 사용자가 창 닫기(X)를 눌렀을 때:
     - `WindowEvent::CloseRequested`: 백그라운드 파일 감시 스레드(`WATCHER_GENERATION`)에 즉시 종료 신호를 보내고, 프론트엔드 `beforeunload`(`releaseMyLocks`, `offline_db` 플러시)와 진행 중인 파일 저장이 완료될 시간을 보장하는가?
     - `WindowEvent::Destroyed`: 잔여 WebView2 프로세스나 좀비 백그라운드 스레드가 남지 않도록 `std::process::exit(0)`으로 완전 종료하는가?
3. [포터블/비관리자 실행 환경 및 안전한 데이터 경로 (`get_safe_data_dir`)]
   - `C:\Program Files` 등 쓰기 권한이 없는 경로에 설치되었을 때 `get_safe_data_dir`가 실행 파일 폴더 → 작업 디렉터리 → `%APPDATA%` → `%TEMP%` 순으로 쓰기 가능 여부를 검증하고, `SAFE_DATA_DIR_CACHE`(`OnceLock`)로 캐싱하여 불필요한 반복 디스크 쓰기 테스트(`.write_test`)를 방지하는가?
4. [외부 프로세스(Python PDF 추출기 / 로컬 LLM) 격리]
   - `extract_pdf_with_python`, `start_pdf_analysis`, `translate_text_hybrid` 등이 `tauri::async_runtime::spawn_blocking` 내부에서 실행되어 메인 UI나 파일 저장 큐(`AppState::write_lock`)를 블로킹하지 않는가?

출력:
A. Tauri v2 빌드 모드별 설정 및 산출물 비교표
B. IPC 명령(`invoke_handler`) 등록 전수 대조표 (누락된 명령 유무 확인)
C. 윈도우 종료·재시작·비관리자 계정 실행 시 위험 및 검증 결과
```

---

## 8. A5 — QA / Fault-Injection Test Designer 프롬프트

```text
당신은 다중 사용자 데스크톱 앱의 QA 리드다. 단순 기능 테스트가 아니라 10명 이상의 사용자가 동시에 NAS JSON을 편집할 때 발생하는 롤백·동시 쓰기·NAS 장애를 재현하는 테스트 계획을 설계하라.

필수 테스트 시나리오 (본 앱 맞춤형 12대 시나리오):
1. [T-01 서로 다른 셀 동시 편집 (Auto-Merge)]
   - 사용자 A는 요구조건 탭의 행 1을, 사용자 B는 행 2를 동시에 수정·저장한다.
   - 기대 결과: `ConflictModal` 없이 `executeSmartMerge`로 양쪽 변경사항이 100% 자동 병합되고 `.version`이 순차 증가한다.
2. [T-02 동일 행·동일 셀 동시 편집 (Cell Lock & ConflictModal)]
   - 사용자 A가 셀 `REQ-001:title`을 더블클릭해 편집 중일 때 사용자 B가 동일 셀 클릭 시 `[접근 제한]` 알림이 뜨는지 확인한다.
   - 네트워크 지연으로 잠금 전 동시 수정이 발생했을 때 `ConflictModal`이 즉시 표시되고, 선택한 값(`local` 또는 `server`)이 커스텀 컬럼·담당자·서식까지 정확히 반영되는지 확인한다.
3. [T-03 연속 VERSION_CONFLICT 발생 시 Baseline(lastSavedPayload) 보존 시험 (R1/R3 롤백 재현 시험)]
   - 사용자 A가 병합 저장(`executeSmartMerge` 내 `save_data`)을 시도하는 순간 사용자 C가 먼저 저장하여 A의 병합 저장이 `VERSION_CONFLICT`로 실패하게 만든다.
   - 기대 결과: A의 `lastSavedPayload.current`가 미저장 상태로 오염되지 않고, 다음 재시도/재병합에서 A의 수정사항이 절대 구버전으로 롤백되지 않아야 한다.
4. [T-04 벌크재 분석(`bulk_analysis`) 14개 세부탭 동시 편집]
   - 사용자 A는 '선체(hull)' 세부탭을, 사용자 B는 '배관(piping)' 세부탭을, 사용자 C는 하단 특기사항 메모(`notes`)를 동시에 수정한다.
   - 기대 결과: `subTabs`와 `notes`가 세부탭 키별로 3-Way 병합되어 어느 한쪽의 세부탭 데이터도 유실되지 않는다.
5. [T-05 10인 동시 접속 시 초기 로드 폭주(Startup Write Storm) 차단 시험]
   - 10대의 PC가 동시에 앱을 실행하여 동일 NAS 파일을 열었을 때, 사용자 편집이 없다면 `save_data`가 단 1회도 호출되지 않아야 한다.
6. [T-06 10인 동시 저장 경합 (Lock Jitter & Unique Temp File)]
   - 10대의 PC가 동시에 `save_data`를 호출했을 때, 각 PC가 `.{COMPUTERNAME}_{PID}.tmp`를 사용하고 지터 대기를 통해 순차적으로 저장 및 3-Way 병합을 완료하며 파일 손상이 0건이어야 한다.
7. [T-07 NAS 순간 순단(1~5초) 및 재연결 복구]
   - 저장 직전 또는 읽기 도중 네트워크 공유 연결을 일시 차단했을 때, 빈 파일(`{}`)로 초기화되지 않고 `offline_local` 상태 표시 후 연결 복구 시 `pendingSavePayloadRef`가 자동 반영되는지 확인한다.
8. [T-08 저장 도중 앱 강제 종료 (Zombie Lock 자동 청소)]
   - PC 1이 `.lock` 또는 `locks/item_*.lock`을 생성한 직후 프로세스를 강제 종료(Kill)한다.
   - 기대 결과: 동일 PC 재실행 시 즉시, 타 PC에서는 단조 타이머 12초(파일 락) / NAS 시간 기준 60초(셀 락) 경과 후 좀비 락이 자동 청소되고 정상 저장된다.
9. [T-09 PC 간 시계 오차(Clock Skew ±30분) 환경에서의 잠금 시험]
   - PC A의 윈도우 시계를 30분 빠르게, PC B의 시계를 30분 느리게 설정한 뒤 셀 잠금(`acquire_item_lock`)과 접속자 표시(`sync_collaboration_state`)를 테스트한다.
   - 기대 결과: NAS 서버 파일 `mtime` 기준 상대 비교를 통해 시계 오차와 무관하게 잠금과 접속자 수가 정확히 유지된다.
10. [T-10 SMB 파일 감시(Watcher) 이벤트 누락 모사]
    - OS 파일 감시 이벤트가 전달되지 않는 상황에서도 2.5초 주기 `sync_collaboration_state`의 `currentVersion` 감지 및 10초 하트비트의 `get_data_version` 감지로 타인의 변경사항이 자동 병합되는지 확인한다.
11. [T-11 손상된 JSON / 0바이트 파일 주입 시 자동 복구]
    - 시험용 NAS 데이터 파일을 강제로 0바이트 또는 깨진 JSON으로 만든 뒤 앱을 실행했을 때, `.safeguard.bak` 또는 `.bak`에서 원본 데이터가 즉시 복구되는지 확인한다.
12. [T-12 내장 시뮬레이터(`AgentAuditSimulator.tsx`) 스트레스 테스트]
    - 앱 내 에이전트 감사 시뮬레이터를 구동하여 다중 에이전트 동시 읽기·쓰기·충돌 시나리오를 반복 검증한다.
```

---

## 9. A6 — Adversarial Cross-Checker 프롬프트

```text
당신은 다중 사용자 동기화 시스템의 독립 레드팀 검수자다. A0~A5의 결론과 적용된 코드 패치를 그대로 받아들이지 말고 반례(Counter-example)를 찾아라.

중점 반박 질문:
1. `executeSmartMerge`가 실행되는 도중(`await invoke("read_data")` 비동기 대기 중) 사용자가 화면에서 추가로 타이핑한 셀 값은 병합 후 유실되지 않는가? (`myDataAtStart` 스냅샷과 `setTabDataMap` 함수형 업데이트 재적용 로직을 검증하라.)
2. `executeSmartMerge`가 동시에 두 번 중첩 실행될 가능성(예: 파일 워처 이벤트와 `sync_collaboration_state` 폴링이 동시에 버전 상승을 감지)이 `isMergingRef.current` 뮤텍스로 완벽히 차단되는가?
3. `applyData` 내부의 중복 행 제거 가드(`seenIds`, `seenSignatures`)가 사용자가 의도적으로 '행 복제' 또는 '빈 행 다수 추가'를 수행했을 때 정상 행을 오판하여 삭제할 위험은 없는가? (`sig.length > 5` 조건을 검증하라.)
4. `read_ga_data`와 `save_ga_data`(G/A 도면 JSON)도 메인 데이터와 동일하게 고유 임시 파일(`.{machine}_{pid}.tmp`)과 비동기 지터 락을 사용하여 다중 사용자 충돌로부터 안전한가?
5. `create_hourly_backup`(정각 백업)을 10명의 클라이언트가 동시에 호출할 때 백업 파일이 깨지거나 충돌하지 않는가? (`tmp_backup` 생성 후 `rename` 패턴 확인)

각 반박은 [반박 대상 주장 → 구체적 실패 순서(1, 2, 3...) → 코드 근거(`파일:행`) → 결과 → 해소 여부/추가 조건] 형식으로 작성하라.
```

---

## 10. A7 — Release & Recovery Auditor 프롬프트

```text
당신은 폐쇄망 데스크톱 앱의 배포 승인, 데이터 백업, 복원 및 버전 호환성 담당자다.

점검 항목:
1. 백업 3중 안전망 동작 확인:
   - 실시간 직전 백업: `{path}.bak`
   - 대용량 급감 방어 백업: `{path}.safeguard.bak` (파일 크기가 50KB 이상에서 1/4 미만으로 줄어들 때 자동 보존)
   - 시간별 스냅샷 백업: `backup/{stem}_{YYMMDD_HH}.json` 및 일자 변경 시 신규 일자 파일(`_{YYMMDD}.json`) 복사 프롬프트
2. 구버전 데이터 스키마 호환성:
   - `applyData`(`src/App.tsx`)에서 구버전 탭 ID(`timeline`, `ship_schedule`, `ce_dashboard`) 및 커스텀 컬럼 순서가 손실 없이 로드되는지 확인하라.
3. 폐쇄망 배포 산출물 점검:
   - 일반 사내 PC 배포용 설치 파일 (`npm run tauri:build`)
   - WebView2 미설치/인식불가 PC용 Fixed Runtime 내장 설치 파일 (`npm run tauri:build:fixed`)
   - 앱 바이너리 롤백과 NAS JSON 데이터 복원을 철저히 분리하여, 앱 재설치/업데이트 시 NAS의 최신 사용자 데이터가 초기 더미 데이터로 덮어써지지 않음을 보증하라.
```

---

## 11. 롤백 현상을 분류하는 진단 템플릿 (본 앱 코드 매핑 포함)

| 유형 | 관찰 증상 | 본 앱에서 확인할 핵심 코드/파일 | 우선 의심할 원인 및 방어 기제 |
|---|---|---|---|
| **R1. UI 상태 역전** | 화면 값만 과거 값으로 바뀌고 NAS 파일은 최신이거나 내 입력이 직전 값으로 튀는 현상 | `src/App.tsx`: `executeSmartMerge`, `smartMergeVal`, `__activeEditingCellKey` | 1) 병합 중 `save_data` 실패 시 `lastSavedPayload.current`가 오염되어 다음 병합에서 내 값이 `baseVal`로 오인됨 (I1 불변조건으로 해결)<br>2) 현재 타이핑 중인 셀(`__activeEditingCellKey`) 보호 누락 |
| **R2. 로컬 캐시 롤백** | 재시작/새로고침 후 값이 과거로 돌아옴 | `src/App.tsx`: `initServer`, `fetchData`, `localStorage('offline_db')` | Tauri 데스크톱 모드에서 NAS `read_data` 대신 오래된 `localStorage`가 읽히는 경우 (Tauri 모드에서는 반드시 `read_data` 및 `.bak` 복구 우선) |
| **R3. NAS 파일 덮어쓰기** | 여러 사용자 저장 후 한쪽 변경(특히 벌크재 세부탭, 게시판, 담당자)이 사라짐 | `src/App.tsx`: `executeSmartMerge` (`subTabs`, `notes`, `boardItems`, `assigneesPool`) | 1) `expected_version` 검증 우회<br>2) `bulk_analysis.subTabs` 전체 객체 덮어쓰기 (세부탭별 3-Way 병합으로 해결) |
| **R4. 동기화 재생 역전** | 늦게 도착한 파일 감시 이벤트가 방금 저장한 상태를 덮음 | `src/App.tsx`: `lastSaveRef.current`, `get_data_version`, `isSavingRef`, `isMergingRef` | `remoteVer > lastSaveRef.current` 단조 증가 버전 비교 누락 또는 병합 중 중복 진입 |
| **R5. 부분 쓰기/손상** | JSON 파싱 오류, 0바이트 빈 파일, 레코드 전체 초기화 | `src-tauri/src/main.rs`: `save_data`, `save_ga_data`, `read_data` | 1) 공용 `.tmp` 충돌 또는 직접 `truncate` 쓰기 (`.{machine}_{pid}.tmp` 원자적 교체로 해결)<br>2) NAS 순단 시 `exists() == false`를 신규 파일로 오판해 `{}` 덮어쓰기 (`.bak`/`.version` 확인 가드로 해결) |
| **R6. 중복 반영** | 동일 행이 2배, 3배로 복제되어 파일 용량이 급증함 | `src/App.tsx`: `applyData` (Deduplication Guard) | 비정상 병합 루프로 인한 행 중복 누적 (`seenIds` 및 `seenSignatures` 정제 가드로 차단) |
| **R7. 조용한 충돌** | 두 사용자가 같은 셀을 수정했는데 모달 없이 한쪽 값만 남음 | `src/App.tsx`: `smartMergeVal`, `conflicts` 배열 / `ConflictModal.tsx` | `ConflictModal`에 `customColumns`, `assignees`, `richText`, `indent` 전달 누락 또는 `activeLocks` 미전달 |
| **R8. 빌드/환경 차이** | 특정 사내 PC에서만 앱이 안 열리거나 공유 폴더 접근 실패 | `src-tauri/src/main.rs`: `check_webview2_environment`, `convert_to_unc_path`, `get_safe_data_dir` | 1) WebView2 미인식 (`tauri:build:fixed`로 해결)<br>2) 네트워크 드라이브 문자(`Z:\`) 매핑 불일치 (`convert_to_unc_path` UNC 변환으로 해결)<br>3) PC 시계 오차(`LOCK_FIRST_SEEN` 및 NAS `mtime` 비교로 해결) |

---

## 12. 현행 코드 기준 Gate 0 ~ Gate 4 실전 검수 및 패치 반영 요약표

본 프롬프트 체계(A1~A7)에 따라 현행 코드베이스를 실제 검수하여 확인 및 조치 완료한 핵심 항목은 다음과 같습니다.

| 이슈 ID | 등급 | 분류 | 위치 (`파일:함수`) | 발견된 원인 (진단 근거) | 적용된 패치 내용 (프론트엔드 / 백엔드 분리) | 상태 |
|---|---|---|---|---|---|---|
| **ISS-01** | **P0** | R1 / R3 | `src/App.tsx`: `executeSmartMerge`, `ConflictModal.onResolve` | `save_data`가 성공하기 전에 `lastSavedPayload.current`를 병합 페이로드로 먼저 갱신하여, 동시 저장 충돌(`VERSION_CONFLICT`) 발생 시 다음 병합에서 내 수정값이 `baseVal`로 오인되어 서버 구버전 값으로 롤백됨 | **[프론트엔드]** `save_data`가 실제 성공(`newModified` 반환)하기 전까지 `lastSavedPayload.current`를 `normalizedTheirDataStr`(실제 NAS 디스크 상태)로 유지하고, 실패 시 `pendingSavePayloadRef`에 보존 후 지터 재시도하도록 수정 | **패치 완료** |
| **ISS-02** | **P0** | R3 | `src/App.tsx`: `executeSmartMerge` (`subTabs`, `notes`, 상위 컬렉션) | `bulk_analysis`의 15개 세부탭(`subTabs`)을 단일 속성으로 비교·덮어써서 타 사용자의 다른 세부탭 편집이 유실되며, `boardItems`/`tipsItems`/`assigneesPool`이 서버 값으로만 덮어써짐 | **[프론트엔드]** `subTabs` 내부의 각 `subKey`별로 행(`requirements`)·열(`columns`)·메모(`notes`) 단위 3-Way 병합을 구현하고, `assigneesPool`·`boardItems`·`tipsItems`·`quoteExchangeRates`도 ID/키 기반 3-Way 병합 적용 | **패치 완료** |
| **ISS-03** | **P0** | R5 | `src-tauri/src/main.rs`: `read_data`, `save_data`, `save_ga_data` | NAS 순간 순단 시 파일 미존재로 오판해 `{}`로 초기화할 위험 및 공용 `.tmp` 파일 충돌 위험 | **[백엔드]** `read_data` 시 8회 재시도 및 `.safeguard.bak`/`.bak`/`.version` 존재 시 `{}` 초기화 절대 금지. `save_data` 및 `save_ga_data` 모두 `.{COMPUTERNAME}_{PID}.tmp` 고유 임시 파일 + `sync_all()` + 원자적 `rename`/`copy` 적용 | **패치 완료** |
| **ISS-04** | **P1** | R7 | `src/App.tsx`, `Spreadsheet.tsx`, `BulkAnalysisDashboard.tsx` | 메인 `Spreadsheet` 및 `BulkAnalysisDashboard`에 `currentUser`, `activeLocks` Props 전달이 누락되어 셀 잠금이 동작하지 않았고, 셀 A→셀 B 직접 이동 시 이전 셀 잠금이 즉시 해제되지 않음 | **[프론트엔드]** `Spreadsheet`와 `BulkAnalysisDashboard`에 `currentUser` 및 `activeLocks`를 연결하고, `setActiveCellEditor`에서 다른 셀 클릭 시 이전 셀의 `release_item_lock`을 즉시 호출하도록 개선 | **패치 완료** |
| **ISS-05** | **P1** | R8 | `src-tauri/src/main.rs`: `cleanup_stale_lock_if_needed`, `acquire_item_lock`, `sync_collaboration_state` | 폐쇄망 PC 간 시계 오차(Clock Skew) 발생 시 타임스탬프 비교가 왜곡되어 정상 잠금이 삭제되거나 영구 잠금됨 | **[백엔드]** 프로세스 내 단조 타이머(`LOCK_FIRST_SEEN` `std::time::Instant`, 최소 12초 보장)와 NAS 서버가 기록한 파일 메타데이터 수정 시각(`mtime` 상대 비교 `get_file_age_secs_against_nas`)으로 시계 오차 100% 무력화 | **패치 완료** |
| **ISS-06** | **P1** | R4 / 성능 | `src-tauri/src/main.rs` & `src/App.tsx` | 10인 접속 시 2초마다 3번의 IPC 호출 및 워처/하트비트마다 수십 MB 메인 JSON을 중복 로드하여 NAS SMB 대역폭 병목 유발 + 앱 최초 실행 직후 10대 PC가 동시에 중복 저장 수행 | **[백엔드/프론트엔드]** 4바이트 `.version`만 읽는 `get_data_version`과 단일 통합 폴링 `sync_collaboration_state`를 도입하여 NAS 트래픽을 90% 이상 절감하고, 초기 로드 시 `lastSavedPayload.current`를 초기화하여 불필요한 초기 덮어쓰기 차단 | **패치 완료** |
| **ISS-07** | **P2** | 감사로그 / 종료 | `src/App.tsx` (`executeSave`), `src-tauri/src/main.rs` (`on_window_event`) | 1) 저장 시 `lastSavedPayload`가 먼저 갱신되어 Changelog Diff가 빈 값으로 나오는 문제<br>2) 창 닫기(`CloseRequested`) 시 즉시 `exit(0)`되어 `beforeunload` 잠금 해제가 중단되는 문제 | **[프론트엔드]** `prevPayloadForDiff` 스냅샷 보존으로 정확한 변경 이력 기록<br>**[백엔드]** `CloseRequested`에서 워처 스레드만 먼저 중지하고 `Destroyed`에서 `exit(0)` 호출 | **패치 완료** |

---

## 13. 오케스트레이터에 넣을 첫 실행 프롬프트 (본 앱 맞춤형)

추가 기능 변경이나 후속 정기 감사 시, 아래 프롬프트를 오케스트레이터에게 입력하여 Gate 0~Gate 2 감사를 즉시 실행할 수 있다.

```text
다중 사용자 안정성 감사의 Gate 0~Gate 2를 시작하라.

대상 애플리케이션 컨텍스트:
- 아키텍처: Tauri v2 (src-tauri/src/main.rs) + React 19 단일 파일 번들 (src/App.tsx, src/components/Spreadsheet.tsx, src/components/BulkAnalysisDashboard.tsx, src/components/ConflictModal.tsx)
- 운영 환경: 오프라인/폐쇄망, 10명 이상 동시 사용자, 불안정한 Windows SMB/NAS 공유 폴더
- 데이터 원본(SOT): NAS 공유 폴더의 메인 JSON ({activeDataPath}.json) + 보조 파일 (.version, .lock, .{machine}_{pid}.tmp, .bak, .safeguard.bak, locks/item_*.lock, presence/*.json, changelogs/*.jsonl, ga_drawing.json)

먼저 다음을 읽기 전용으로 수행하라:
1. src-tauri/src/main.rs와 src/App.tsx의 모든 데이터 읽기·쓰기·병합·잠금·복구 지점을 파일·함수·행 번호 기준으로 추적한다.
2. 제5절(A2)의 7대 데이터 불변조건(I1~I7)과 제6절(A3)의 5대 NAS 복원력 조건이 현재 코드에서 깨지는 경로가 있는지 정밀 검사한다.
3. 특히 다음 4가지 고위험 경로를 중점 감사한다:
   - (1) executeSmartMerge 및 ConflictModal에서 save_data 실패 시 lastSavedPayload.current 기준점 보존 여부 (R1/R3 롤백)
   - (2) tabDataMap 내 중첩 구조(bulk_analysis.subTabs, notes) 및 상위 컬렉션(boardItems, tipsItems, assigneesPool, quoteExchangeRates)의 3-Way 병합 누락 여부
   - (3) NAS 일시 단절 시 read_data의 빈 객체({}) 초기화 차단 및 .safeguard.bak/.bak 자동 복구 여부
   - (4) 폐쇄망 PC 간 시계 오차(Clock Skew) 시 LOCK_FIRST_SEEN(단조 타이머) 및 get_file_age_secs_against_nas(NAS mtime 기준) 동작 여부
4. A6(레드팀 반박) 관점에서 실패 시나리오(1, 2, 3...)를 구성하여 잠재적 결함을 도출하고 P0~P3으로 등급화한다.
5. 수정이 필요한 경우 반드시 [프론트엔드 수정 사항]과 [백엔드 수정 사항]으로 분리하여 최소 단위 패치 계획을 제시하라.
```

---

## 14. 최종 안정화 완료 판정표 (Release Gate Checklist)

아래 항목이 모두 확인되기 전에는 '완전 해결' 또는 '안정화 완료'라고 단정하지 않는다.

- [x] 원본 데이터(`{activeDataPath}.json`, `.version`, `ga_drawing.json`)와 로컬 캐시(`offline_db`, `IndexedDB`, `user_config.json`)의 역할 및 신뢰 경계가 문서화되어 있다.
- [x] `save_data`가 백엔드에서 실제 성공(`Ok(new_version)`)하기 전에는 3-Way 병합 기준점(`lastSavedPayload.current`)을 갱신하지 않는다 (불변조건 I1).
- [x] 일반 탭뿐만 아니라 벌크재 분석의 15개 중첩 세부탭(`bulk_analysis.subTabs`), 메모(`notes`), 게시판(`boardItems`), 팁(`tipsItems`), 담당자(`assigneesPool`), 환율(`quoteExchangeRates`)에 대해 3-Way 병합이 동작한다 (불변조건 I2, I3).
- [x] 같은 행·같은 셀에 대한 동시 변경 충돌 시 기본 필드, `customColumns`, `assignees`, `richText`, `indent`가 모두 `ConflictModal`을 통해 누락 없이 해결된다 (불변조건 I4).
- [x] `Spreadsheet` 및 `BulkAnalysisDashboard`에 `currentUser`, `activeLocks`가 전달되어 셀 단위 잠금(`acquire_item_lock`)과 셀 이동 시 즉시 해제(`release_item_lock`)가 동작한다 (불변조건 I5).
- [x] 폐쇄망 PC 간 시계 오차(Clock Skew)에 영향받지 않도록 백엔드 단조 타이머(`LOCK_FIRST_SEEN`)와 NAS 서버 파일 수정 시각(`mtime`) 기준 비교가 적용되어 있다 (불변조건 I6).
- [x] NAS 순간 순단이나 타 PC의 `rename` 도중 `read_data`가 호출되더라도 `.safeguard.bak`, `.bak`, `.version`이 존재하면 절대 빈 데이터(`{}`)로 덮어쓰지 않는다.
- [x] 모든 파일 쓰기(`save_data`, `save_ga_data`, `create_hourly_backup`)는 프로세스별 고유 임시 파일(`.{COMPUTERNAME}_{PID}.tmp`)과 `sync_all()` 후 원자적 교체를 사용한다.
- [x] 파일 감시(`start_file_watcher`), 2.5초 통합 협업 폴링(`sync_collaboration_state`), 10초 하트비트가 4바이트 `.version`(`get_data_version`)을 통해 동작하여 10인 접속 시 NAS 대역폭 병목을 유발하지 않는다.
- [x] Tauri v2 빌드 설정이 기본 경량 빌드(`tauri:build`)와 사내 WebView2 미인식 PC용 Fixed Runtime 빌드(`tauri:build:fixed`)로 분리되어 오프라인 환경에서 즉시 선택 빌드가 가능하다.
- [ ] 실제 운영 NAS와 동일한 SMB 공유 폴더에서 10명 이상 동시 접속 및 네트워크 단절(Fault-Injection) 현장 검증 테스트(제8절 T-01 ~ T-12)를 완료했다.
