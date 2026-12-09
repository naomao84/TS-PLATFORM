# [오프라인 폐쇄망 전용] WebView2 Fixed Version 구성 및 선택 빌드 완벽 가이드

본 문서는 **오프라인 개발 환경에 이미 Microsoft Edge WebView2 Fixed Version 파일(폴더)을 보관하고 있는 상황**에서, 외부 CDN 다운로드 없이 이를 프로젝트에 정확히 배치하고, 내장형(Fixed Version)과 시스템 설치형(Offline Installer)을 선택하여 빌드하는 실무 절차를 설명합니다.

---

## 1. 사용자의 3가지 핵심 질문 답변 및 검토

### Q1. Fixed Version 폴더가 이미 오프라인 PC에 있습니다. 공식 CDN 다운로드가 필요한가요?
> **답변: 전혀 필요 없습니다.**
> - 이전의 다운로드 스크립트는 온라인 환경용이었으며, 폐쇄망 환경에서는 이미 보유하고 계신 폴더를 프로젝트의 표준 위치(`src-tauri/WebView2FixedRuntime`)로 복사하거나 경로를 지정하시면 됩니다.
> - Tauri 번들러는 로컬 디스크의 지정된 폴더만 읽어서 앱 내에 패키징하므로, **인터넷 연결 없이 100% 독립 빌드**됩니다.

---

### Q2. 내장형과 시스템 오프라인 설치형은 어떻게 선택하여 빌드하나요?
> **답변: `package.json`에 구성된 전용 빌드 스크립트로 분리하여 실행할 수 있습니다.**

#### A. [모드 1: 평상시 표준 빌드] (Fixed Version 미포함, 경량/초고속)
- **용도**: 일상 개발, 빠른 로컬 테스트, 일반 PC 배포
- **바이너리 용량**: 약 30MB (매우 가벼움)
- **빌드 시간**: 수 초 내외 (초고속)
- **빌드 명령어**:
  ```bash
  npm run tauri:build
  ```

#### B. [모드 2: 필요시 폐쇄망 배포용 빌드] (Fixed Version 내장, 100% 실행 보장)
- **용도**: 인터넷 차단 PC, 일반 사원(Non-Admin) PC, WebView2 미인식 PC 배포
- **바이너리 용량**: 약 200MB (Chromium 고정 런타임 내장)
- **실행 안정성**: OS 환경, 인터넷 유무와 상관없이 100% 무조건 실행
- **빌드 명령어**:
  ```bash
  npm run tauri:build:fixed
  ```

#### C. [대화형 원클릭 빌드 메뉴] (터미널 번호 선택)
Windows 탐색기에서 **`build.bat` 더블클릭** 또는:
```bash
npm run build:menu
```
실행 시 터미널에서 `[1] 평상시 표준 빌드`, `[2] 폐쇄망 빌드`를 번호로 즉시 선택할 수 있습니다.


---

### Q3. Fixed Version 폴더는 어디에 배치해야 하나요?
> **답변: `src-tauri/tauri.conf.json`이 있는 디렉토리가 기준이므로, 표준 위치는 `src-tauri/WebView2FixedRuntime/` 입니다.**

#### 3.1 프로젝트 내 폴더 구조
프로젝트 최상위(루트) 기준:
```text
프로젝트루트/
  ├── src/
  ├── src-tauri/
  │   ├── tauri.conf.json                   (설정 파일)
  │   ├── tauri.offline-fixed.conf.json     (Fixed Version 빌드 설정)
  │   └── WebView2FixedRuntime/             ★ [여기에 배치]
  │       ├── msedgewebview2.exe            ★ (실행파일이 바로 보여야 함!)
  │       ├── msedge.dll
  │       ├── msedgewebview2.exe.manifest
  │       ├── Locales/
  │       └── ... (기타 런타임 DLL 및 파일들)
  └── package.json
```

#### 3.2 ⚠️ 가장 흔한 실수: "2중 폴더 구조" 주의
압축을 풀거나 폴더를 복사할 때 폴더 이름이 중첩되어 다음과 같이 되는 경우가 많습니다:
- ❌ **잘못된 배치 (2중 폴더)**:
  `src-tauri/WebView2FixedRuntime/Microsoft.WebView2.FixedVersionRuntime.126.0.2592.87.x64/msedgewebview2.exe`
  *(이렇게 되면 Tauri 빌더가 상위 폴더에서 실행파일을 찾지 못해 빌드 에러가 발생합니다!)*
- ✅ **올바른 배치**:
  `src-tauri/WebView2FixedRuntime/msedgewebview2.exe`
  *(하위 폴더 안의 모든 파일과 폴더를 `src-tauri/WebView2FixedRuntime/` 바로 아래로 꺼내놓으셔야 합니다.)*

---

## 2. 오프라인 로컬 폴더 연동 실무 절차

보관 중인 로컬 폴더를 배치하는 방법은 다음 2가지 중 편한 방법을 선택하시면 됩니다:

### 방법 1: 원클릭 자동 연동 스크립트 실행 (추천)
프로젝트에 준비된 배치 스크립트에 보유 중인 폴더 경로를 인자로 넘겨주면, 2중 폴더 여부를 스스로 감지하여 표준 위치로 복사해 줍니다.

**Windows 명령 프롬프트(CMD) 또는 배치 파일 실행:**
```cmd
scripts\link_webview2_fixed.bat "D:\보관패키지\126.0.2592.87"
```
*(경로 인자 없이 그냥 `scripts\link_webview2_fixed.bat`을 더블클릭하면 대화형으로 폴더 경로를 입력받습니다.)*

### 방법 2: 수동 복사
1. 탐색기에서 보관 중인 Fixed Version 폴더를 엽니다.
2. `msedgewebview2.exe`가 있는 위치의 모든 파일과 폴더를 전체 선택(Ctrl+A) -> 복사(Ctrl+C)합니다.
3. 프로젝트의 `src-tauri/WebView2FixedRuntime/` 폴더로 들어가서 붙여넣기(Ctrl+V)합니다.

---

## 3. 오프라인 빌드 실행

폴더 배치가 완료되었으면 다음 명령어로 빌드합니다:

```bash
# 1. 프론트엔드 및 전체 빌드 준비
npm run build

# 2. Fixed Version 포함 Tauri 패키지 생성
npm run tauri:build:fixed
```

빌드가 완료되면 `src-tauri/target/release/bundle/nsis/` (또는 `msi/`) 폴더에 **어떤 사내 PC에서든 사전 설치 없이 100% 실행되는 설치/실행 파일**이 생성됩니다.

---

## 4. [현장 팁] 재빌드 없이 기존 PC에서 즉시 구동하는 방법

만약 빌드를 다시 하지 않고, 이미 배포된 `.exe` 파일이 있는 PC에서 당장 실행해야 한다면:
1. 배포된 실행 파일(`Business Requirements.exe`)과 **동일한 폴더**에 보관 중인 `WebView2FixedRuntime` 폴더를 복사합니다.
2. 같은 위치에 `run.bat` 파일을 만들고 아래 코드를 입력하여 실행합니다:
   ```bat
   @echo off
   set WEBVIEW2_BROWSER_EXECUTABLE_FOLDER=%~dp0WebView2FixedRuntime
   start "" "%~dp0Business Requirements.exe"
   ```
   Windows의 WebView2 로더가 환경 변수를 감지하여 레지스트리 검색을 생략하고 해당 폴더의 런타임으로 즉시 기동됩니다.
