# 단일 HTML 내보내기 가이드 (Single HTML Export Guide)

본 문서는 현재 애플리케이션에 적용된 **단일 HTML(Single HTML) 파일 빌드 및 내보내기**에 대한 기술적 로직과 설정 방법을 안내합니다. 
이 가이드를 통해 다른 애플리케이션에서도 네트워크 연결 없이 독립적으로 실행 가능한 오프라인 프론트엔드 환경을 구축할 수 있습니다.

## 1. 개요 (Overview)

단일 HTML 내보내기는 React 및 Vite로 개발된 애플리케이션의 모든 결과물(JavaScript, CSS, 이미지 등)을 하나의 `index.html` 파일로 인라인(Inline)시켜 빌드하는 기술입니다. 

### 목적 및 장점
- **오프라인 완전 구동**: 외부 리소스(CDN, 별도 JS/CSS 파일) 로딩 없이 브라우저나 데스크톱 앱(Tauri, Electron) 환경에서 즉시 실행 가능합니다.
- **배포 및 관리 용이성**: 파일 하나만 배포하면 되므로, 서버 없이도 로컬 파일 시스템에서 직접 열어(`file://`) 사용할 수 있습니다.
- **보안 및 폐쇄망 대응**: 외부 네트워크 접근이 차단된 폐쇄망(보안 환경)에서의 데스크톱 네이티브 앱 배포에 최적화되어 있습니다.

---

## 2. 필수 의존성 설치

단일 HTML 빌드를 위해서는 `vite-plugin-singlefile` 플러그인이 필요합니다.
다른 앱에 적용할 때 아래 명령어를 통해 개발 의존성으로 설치합니다.

```bash
npm install -D vite-plugin-singlefile
```

---

## 3. 핵심 기술 로직 및 Vite 설정 (`vite.config.ts`)

Vite의 기본 빌드 동작은 자산(Assets)을 청크(Chunk) 파일로 분리하는 것이지만, 단일 HTML을 구성하기 위해 두 가지 주요 설정을 적용해야 합니다.

### 설정 코드 예시

```typescript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { viteSingleFile } from 'vite-plugin-singlefile'; // 플러그인 임포트

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      viteSingleFile(), // 단일 파일 빌드 플러그인 활성화
    ],
    build: {
      // 100MB 이하의 모든 에셋(이미지, 폰트 등)을 Base64 형태로 HTML에 인라인 처리
      assetsInlineLimit: 100000000, 
    },
    // 기타 설정...
  };
});
```

### 기술적 상세
1. **`viteSingleFile()`**: 생성되는 모든 JavaScript와 CSS 청크 파일을 `index.html` 내의 `<script>`와 `<style>` 태그로 주입(Inject)합니다.
2. **`build.assetsInlineLimit: 100000000`**: 일반적인 설정에서는 크기가 큰 이미지나 에셋은 별도 파일로 분리됩니다. 하지만 한계치(Limit)를 매우 높게(약 100MB) 설정함으로써 프로젝트 내의 모든 정적 에셋이 Base64 인코딩되어 HTML 내부에 포함되도록 강제합니다.

---

## 4. 프론트엔드 개발 시 주의사항

단일 HTML 및 완전 오프라인 환경을 목표로 개발할 때, 다음과 같은 제약 사항을 반드시 준수해야 합니다.

### 4.1. 외부 리소스 로드 금지
- 폰트, 아이콘, 라이브러리를 외부 CDN(`https://...`)에서 불러오지 않아야 합니다.
- **해결책**: 필요한 폰트나 에셋은 프로젝트의 `/src/assets` 폴더 내에 포함시키고 로컬 모듈로 임포트(`import`)하여 Vite가 인라인 처리할 수 있도록 만듭니다. (또는 아이콘의 경우 `lucide-react`와 같이 SVG를 직접 렌더링하는 라이브러리를 사용합니다.)

### 4.2. 라우팅 (Routing)
- 로컬 파일(`file://`) 프로토콜로 실행될 때, 브라우저 히스토리 API를 사용하는 `BrowserRouter`는 동작하지 않거나 새로고침 시 경로를 찾을 수 없는 문제가 발생합니다.
- **해결책**: `HashRouter`를 사용하거나, 별도의 라우팅 라이브러리 없이 상태(State) 기반의 조건부 렌더링을 사용하여 화면 전환을 구현해야 합니다.

### 4.3. 데이터 저장 및 로드
- 백엔드 API(REST, GraphQL 등) 통신이 불가능한 로컬 환경일 경우, 브라우저의 `localStorage`, `IndexedDB`를 사용합니다.
- **Tauri 데스크톱 앱 연동 시**: Tauri의 IPC 커맨드와 `@tauri-apps/plugin-fs`를 사용하여 로컬 디렉터리에 JSON/CSV 등 파일 형태로 데이터를 직접 읽고 씁니다.

---

## 5. 데스크톱 네이티브(Tauri) 통합 고려사항

위와 같이 빌드된 단일 HTML 파일은 Tauri와 같은 데스크톱 프레임워크와 결합 시 강력한 시너지를 냅니다.

- **`tauri.conf.json` 설정**: Tauri는 빌드된 프론트엔드 디렉터리(`../dist`)를 바라봅니다. 단일 파일 플러그인을 적용하면 `dist` 폴더에는 오직 `index.html` 1개만 생성되므로 깔끔한 패키징이 가능합니다.
- **완벽한 폐쇄망 호환성**: 외부 서버가 필요 없고, HTML 내부에 앱 구동에 필요한 모든 로직과 에셋이 존재하므로 오프라인 설치/실행이 완벽히 보장됩니다.
