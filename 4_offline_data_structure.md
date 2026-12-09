# 오프라인 환경으로 데이터를 옮기기 위한 구조

본 문서는 오프라인 데스크톱 애플리케이션으로 기획된 앱의 데이터 처리 구조를 명세합니다. 특히 프론트엔드를 단일 HTML로 묶고, 백엔드 로직을 Rust 기반의 `main.rs` 단일 파일에 집중시키는 설계 전략을 포함합니다.

## 1. 프론트엔드 리소스의 내재화 (Single HTML)

웹앱 기반 구조를 오프라인 프로그램으로 옮기기 위한 최우선 과제는 리소스 파편화 방지입니다.
사용자 PC에 프로그램이 설치되거나 이동될 때, 경로 문제나 권한 문제로 인해 외부 JS, CSS 파일이 로드되지 않는 현상을 원천 차단해야 합니다.

*   **Vite Single File Plugin**: 프론트엔드 렌더러가 빌드 과정(Webpack/Vite Build)을 거치면서 수천 개의 TSX/TS 모듈이 단 1개의 JS 번들로, 모든 CSS가 단 1개의 텍스트 덩어리로 변환됩니다.
*   **Base64 미디어 임베딩**: 이미지(`.png`, `.svg`), 폰트 등의 에셋 파일들도 빌드 과정에서 `assetsInlineLimit` 속성을 통해 물리적인 파일이 아닌 Base64 문자열 형태로 HTML 내부에 하드코딩됩니다.
*   **결과**: 빌드 폴더(`dist/`)에는 오직 용량이 커진 `index.html` 단 하나만 남게 되며, Tauri 백엔드는 복잡한 정적 파일 서빙(Static File Serving) 라우터를 구축할 필요 없이 이 파일 하나만 윈도우(WebView)에 띄워주면 구동이 완료됩니다.

## 2. 백엔드 로직 집중화 (Single main.rs)

다수의 Rust 크레이트(Crate)와 복잡한 모듈 구조로 백엔드를 나누는 일반 웹 서버와 달리, 본 프로젝트는 배포 및 유지보수의 극단적 단순화를 위해 **모든 OS 제어 및 I/O 로직을 `src-tauri/src/main.rs` 단일 파일에 집중**시킵니다.

### 주요 명령어(Command) 매크로 명세
다음의 API 인터페이스는 프론트엔드의 `invoke` 호출을 받아 오프라인 디스크(또는 NAS) 작업을 수행합니다. 이 함수들은 반드시 `main.rs` 내에 존재해야 합니다.

*   `read_data(path)`: JSON 파일의 내용을 문자열 또는 `serde_json::Value` 형태로 프론트엔드에 전달. 실패 시 `.bak` 파일을 통한 자동 폴백 기능 내장.
*   `save_data(path, data, expected_version)`: 프론트엔드가 넘긴 JSON 데이터를 파일로 기록. 이때 버전을 비교하는 Optimistic Lock 로직을 포함.
*   `acquire_item_lock` / `release_item_lock`: `locks/` 하위 폴더에 특정 셀에 대한 배타적 접근 권한 파일 생성 및 삭제.
*   `get_active_users` / `get_active_locks`: NAS 스토리지 내 접속자 및 잠금 현황을 스캔하여 반환.
*   `translate_text_hybrid` 등 (Optional): 오프라인 로컬 LLM(Ollama 등) 연동 또는 임시 기능 제공 등을 위해 네트워크 의존성을 제거한 기능.
*   `start_file_watcher`: 백그라운드 스레드에서 OS 이벤트를 훅(Hook)하여 외부 파일 변경 시 프론트엔드로 브로드캐스트(`window.emit`).

### 구조 설계의 이점
*   **컴파일 속도 및 코드 가독성**: AI 에이전트(AI Studio)나 개발자가 모듈 참조(Import/Export) 관계를 파악하느라 시간을 허비하지 않고 단일 파일에서 전체 I/O 맥락을 통제할 수 있습니다.
*   **단일 실행 파일 (Single Executable)**: `main.rs`에서 정의된 로직과 `index.html`로 패킹된 프론트엔드가 Cargo 빌드를 거쳐 `App.exe`라는 단 1개의 파일로 묶여 출력됩니다.

## 3. 프론트엔드 - 백엔드 통신 아키텍처

로컬스토리지(`window.localStorage`)나 IndexedDB 등 브라우저 기반의 저장소는 사용자가 브라우저(캐시)를 초기화하거나 PC를 이동할 때 데이터가 소실됩니다.

*   **영속성 보장**: 앱 내의 모든 "상태(State)" 저장 행위는 브라우저 API가 아닌, Tauri 커맨드를 통해 NAS의 `.json` 또는 `.txt` 파일에 기록되어야 합니다.
*   **통신 래퍼(Wrapper)**: `src/components/Spreadsheet.tsx` 등의 UI 컴포넌트에서는 `@tauri-apps/api/invoke`를 직접 호출하기보다 환경 체크 로직이 포함된 유틸 함수(`getTauriInvoke()`)를 거쳐, 앱이 웹 브라우저 상태로 띄워졌는지(Mocking) 실제 Tauri 앱으로 구동 중인지 구분하여 폴백 처리할 수 있어야 합니다.
