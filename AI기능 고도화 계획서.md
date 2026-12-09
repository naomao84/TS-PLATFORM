# AI 기능 고도화 계획서 (DRM 문서 캡처 및 Vision AI 연동)

## 1. 개요 및 목적
* **목적**: 기존의 PyMuPDF 기반 텍스트 추출 방식이 가진 한계(DRM 문서 접근 불가, 복잡한 레이아웃 파괴)를 극복하기 위해, **OS 레벨의 자동화(RPA)와 Vision AI를 결합한 하이브리드 파이프라인**을 구축합니다.
* **핵심 타겟**: 화면 캡처 방지가 해제된 DRM PDF 문서를 Adobe Acrobat Pro 2020으로 실행한 뒤, 이를 자동으로 순회하며 캡처하고, 로컬 LLM(LM Studio)을 통해 계층적 구조화 데이터(JSON)로 변환합니다.

## 2. 시스템 아키텍처

### 2.1. 전체 워크플로우 (Pipeline)
1. **요청 (Frontend)**: 사용자가 UI에서 'DRM 문서 자동 분석' 버튼 클릭
2. **제어 및 캡처 (Python RPA / Backend)**:
   * 윈도우 창 추적: 'Adobe Acrobat Pro 2020' 창을 찾아 최상단 활성화
   * 뷰어 세팅 자동화: 단축키를 활용하여 '단일 페이지 보기' 및 '전체 화면' 모드로 전환
   * 순회 캡처: 화면 캡처 -> 이미지 로컬 임시 저장 -> `Page Down` 키 입력 -> 대기 -> 캡처 반복
   * 종료 조건 판별: 이전 캡처 이미지와 픽셀 단위로 완벽히 동일할 경우 마지막 페이지로 인식하여 종료
   * 결과 반환: 저장된 이미지 절대 경로 리스트 반환
3. **Vision AI 분석 (Frontend -> LM Studio)**:
   * 반환받은 이미지 리스트를 순회하며 `http://127.0.0.1:1234/v1/chat/completions` 로 API 요청
   * 모델: Gemma-4 26B Vision (또는 호환 모델)
   * Base64 인코딩된 이미지와 고도화된 구조화 프롬프트 전송
4. **데이터 병합 및 렌더링 (Frontend)**:
   * AI가 반환한 JSON 구조체 배열들을 하나로 병합
   * 기존 스프레드시트 컴포넌트에 파싱하여 행(Row) 단위로 렌더링

### 2.2. 모듈별 역할 및 개발 스펙

#### [1] Python RPA 모듈 (`pdf_rpa_capture.py`)
* **사용 라이브러리**: `pyautogui`, `pygetwindow`, `Pillow`, `opencv-python`, `numpy` (모두 사전 설치됨)
* **주요 로직**:
  * 창 활성화: `pygetwindow.getWindowsWithTitle('Adobe Acrobat Pro 2020')`
  * 뷰어 제어: 단축키 `Ctrl+0` (페이지 맞춤) 또는 `Ctrl+L` (전체 화면) 송출을 통해 캡처 환경 균일화
  * 캡처 영역 계산: 해당 윈도우 창의 Bounding Box 좌표 추출 후 크롭 캡처
  * 중복(마지막 페이지) 판별: `cv2.matchTemplate` 또는 `numpy` 배열 비교 (유사도 99% 이상 시 종료)

#### [2] Rust/Tauri 백엔드 (`main.rs`)
* 기존 '서식유지 고급 추출'용 백엔드 코드 정리
* 신규 커맨드 `run_acrobat_rpa_capture` 추가: Python 스크립트 실행 및 결과(JSON 경로 리스트) 프론트엔드 전달 기능 수행

#### [3] React 프론트엔드 (`PdfProcessor.tsx` 및 관련 UI)
* 기존 '서식유지 고급 추출' UI 완전 삭제
* 'DRM 문서 AI 자동 분석' 버튼 및 진행률 프로그레스 바(Progress Bar) 추가
* **프롬프트 엔지니어링**:
  ```json
  // 프롬프트 핵심 지시사항
  "Analyze the provided document image and extract the text with its precise hierarchical structure."
  "Rules:"
  "1. Pay strictly attention to indentation, font weight (boldness), and font size to determine the hierarchy level (1 to 5)."
  "2. Level 1 is the main title or largest bold heading."
  "3. Level 2 is a sub-heading (indented or slightly smaller/unbolded compared to Level 1)."
  "4. Return ONLY a valid JSON array of objects without markdown blocks."
  "Format: [{ \"level\": 1, \"text\": \"...\", \"isBold\": true, \"isIndented\": false }]"
  ```

## 3. 단계별 개발 계획 (Phases)

* **Phase 1: 기존 레거시 정리**
  * `PdfProcessor.tsx` 등 프론트엔드에서 불필요한 '서식유지 고급 추출' UI 및 로직 제거
  * 관련된 불필요 타입 및 상태 제거

* **Phase 2: Python RPA 캡처 스크립트 개발**
  * `src-tauri/src/` 내부에 `pdf_rpa_capture.py` 스크립트 작성
  * Acrobat Pro 활성화, 뷰어 제어 매크로, 캡처 루프 및 유사도 기반 종료 알고리즘 구현

* **Phase 3: Rust 백엔드 연동**
  * Tauri 커맨드 작성 및 Python 스크립트 실행 파이프라인 구축
  * 임시 디렉토리에 이미지 저장 후 프론트엔드로 경로 배열 반환 로직

* **Phase 4: 프론트엔드 통신 및 Vision AI 연동**
  * 로컬 LM Studio(`127.0.0.1:1234`) Vision API 통신용 Service 계층 작성
  * 베이스64(Base64) 이미지 변환 및 스트리밍 응답(JSON) 처리
  * 이미지 캡처 단계 진행률 -> AI 분석 단계 진행률 UI 구현

* **Phase 5: 데이터 바인딩 및 예외 처리 고도화**
  * 추출된 JSON을 스프레드시트(`Spreadsheet.tsx`) 행(Row) 및 열(Column) 데이터에 매핑
  * AI의 JSON 포맷 오류 발생 시 파싱 복구 로직(Fallback) 추가
  * 중간 중단 기능(Abort) 추가

## 4. 위험 요소 (Risk) 및 대비책
* **해상도 및 UI 배율 이슈**: 캡처 환경 모니터의 DPI/배율 설정에 따라 창 좌표가 어긋날 수 있음 -> 창의 위치(Left, Top, Width, Height)를 동적으로 받아와 Pillow로 해당 영역만 정확히 크롭
* **AI 환각(Hallucination) 및 포맷 에러**: Vision 모델이 JSON 포맷을 깨뜨리는 경우 -> 정규표현식(Regex)을 사용하여 강제로 `[{...}]` 블록만 추출하도록 안전장치 마련
* **매크로 제어 중 사용자 간섭**: 캡처가 도는 동안 사용자가 마우스/키보드를 조작하면 꼬일 수 있음 -> UI에 "작업이 완료될 때까지 마우스와 키보드 조작을 멈춰주세요."라는 강력한 경고 모달 표시
