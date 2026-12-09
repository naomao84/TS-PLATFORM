# [요구사항 관리 플랫폼] 로컬 LLM 고도화 및 사이드카 아키텍처 도입 계획서

## 1. 개요 및 목적
현재 개발 중인 'Tauri 기반 오프라인 요구사항 관리 스프레드시트 앱'의 자동 번역 기능을 극대화하기 위해, 기존 외부 의존성(Ollama 설치 등)을 제거하고 **앱 내장형(Sidecar) LLM 아키텍처**로 전환하는 고도화 계획입니다.
제안해주신 `Gemma-4-UD` 모델과 `llama-server`의 결합 기획은 본 앱의 오프라인/보안성 요구사항과 완벽히 부합하며, 이를 본 앱의 구조에 맞게 세밀하게 조정한 최적화 계획을 수립하였습니다.

---

## 2. 기존 기획서 적합성 분석 (본 앱 기준)

| 항목 | 기획서 원안 | 본 앱 적용 시 적합성 및 개선점 |
| :--- | :--- | :--- |
| **추론 엔진** | `llama-server` (CUDA 12) | **적합 (매우 우수)**: Tauri의 `sidecar` 기능과 완벽히 호환되며, Ollama 대비 오버헤드가 적어 오프라인 데스크톱 앱에 최적화됨. |
| **모델 적재** | `Gemma-4-UD` 100% VRAM 오프로딩 | **적합**: RTX A4000 (16GB) 환경에서 13~14GB 모델과 `--flash-attn` 조합은 컨텍스트 메모리 폭발을 막아주어 대량의 엑셀 셀 동시 번역 시 필수적임. |
| **이중 운용** | LM Studio / 자체 Sidecar 모드 분리 | **개선 필요**: 앱 설정 모달에 'AI 엔진 설정' UI를 추가하여 사용자가 포트 및 모드를 유연하게 선택할 수 있도록 구현 필요. |
| **앱 패키징** | `tauri.conf.json` 내 번들링 | **수정 요망**: 14GB에 달하는 모델 파일을 Tauri Installer(`externalBin`)에 직접 번들링하면 빌드/배포가 불가능에 가까움. **`llama-server.exe`만 번들링하고, `.gguf` 모델 파일은 외부 폴더(예: 네트워크 공유 폴더 또는 사용자 AppData)에서 동적으로 로드하도록 경로를 분리해야 함.** |

---

## 3. 최적화된 시스템 아키텍처 (Tauri + React + llama-server)

```text
[ React Frontend (Vite Single File) ] 
   ├─ ⚙️ AI 설정 UI (모드 선택, 모델 파일 경로 지정)
   └─ 🌐 비동기 번역 스트리밍 API 호출 (OpenAI 포맷: /v1/chat/completions)
         │
         ▼ (HTTP API) ──▶ [ 외부 LM Studio ] (127.0.0.1:1234) ─ (모드 A)
         │
         ▼ (HTTP API) ──▶ [ 내장 llama-server ] (127.0.0.1:8080) ─ (모드 B)
[ Tauri Rust Backend (main.rs) ]
   ├─ 🚀 앱 실행 시 사용자 설정에 따라 llama-server Sidecar Spawn
   ├─ 📁 동적 모델 경로 바인딩 (`-m {USER_SELECTED_PATH}`)
   └─ 🛑 앱 종료 시(또는 모드 전환 시) 프로세스 안전 종료 (Kill) 로직
```

---

## 4. 본 앱을 위한 핵심 개발 명세

### 4.1. 프론트엔드 (UI & 상태 관리)
1. **AI 설정 모달 추가**:
   - 실행 모드 선택: `[내장 AI 엔진 사용 (사이드카)]` vs `[외부 AI 서버 사용 (LM Studio/Ollama)]`
   - 모델 파일 경로 선택: 내장 엔진 사용 시 `.gguf` 파일의 로컬 경로를 선택하는 파일 피커 UI.
2. **번역 스트리밍 로직 개편**:
   - 현재 `Spreadsheet.tsx` 내부의 번역 API 호출부를 OpenAI API 표준(`messages`, `stream: true`)으로 통일하여 `llama-server`와 `LM Studio` 양쪽에 모두 대응.

### 4.2. 백엔드 (Rust - Tauri Sidecar Lifecycle)
1. **Sidecar 플러그인 설정 (`tauri.conf.json`)**:
   - `llama-server.exe` 바이너리만 `externalBin`으로 등록하여 인스톨러 용량 최소화.
2. **동적 Spawn 로직 (`src-tauri/src/main.rs`)**:
   - 프론트엔드에서 AI 서버 시작 명령을 내리면 인자를 동적으로 구성하여 실행.
   - 구성 인자: `-m {동적_모델_경로} -ngl 99 --flash-attn -c 8192 --port 8080`
3. **고아 프로세스(Orphan Process) 방지**:
   - Tauri 앱 메인 윈도우가 닫힐 때(`tauri::RunEvent::Exit`), 실행 중인 `llama-server` 프로세스에 종료 시그널을 보내어 VRAM 자원을 확실하게 반환.

### 4.3. 다중 사용자 공유 폴더 환경(Optimistic Lock)과의 조화
- **로컬 캐싱**: 번역 작업은 각 사용자의 로컬 PC 자원(A4000 GPU)을 활용하므로, 번역이 완료된 결과값만 공유 폴더의 JSON 파일로 병합(Merge)되도록 기존의 충돌 방지(Version Conflict) 로직을 그대로 유지.

---

## 5. 단계별 적용 로드맵

* **Phase 1: 백엔드 Sidecar 인프라 구축**
  - `tauri-plugin-shell` 도입 및 `llama-server` 바이너리 테스트.
  - Rust 백엔드에 `start_llm_server`, `stop_llm_server` 커맨드 구현.
* **Phase 2: 설정 UI 및 모델 연동**
  - 앱 내 환경설정에 AI 엔진 선택 및 `.gguf` 모델 경로 지정 UI 추가.
  - 지정한 모델로 서버가 정상 구동되는지 Health Check 로직 구현.
* **Phase 3: 번역 파이프라인 마이그레이션**
  - 기존 번역 호출부를 OpenAI `/v1/chat/completions` 스트리밍 방식으로 전면 교체.
  - 다중 셀 일괄 번역 시 큐(Queue) 처리 또는 병렬 처리 최적화 (API Rate Limit 및 서버 과부하 방지).
* **Phase 4: 폐쇄망 배포 및 VRAM 누수 검증**
  - 오프라인 환경에서 빌드 배포.
  - 앱 강제 종료, 번역 중단 등의 예외 상황에서 GPU VRAM이 정상적으로 반환되는지 중점 테스트.
