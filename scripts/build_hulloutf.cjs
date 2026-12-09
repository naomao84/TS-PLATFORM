#!/usr/bin/env node

/**
 * ==============================================================================
 * 선장 탭(HULLOUTF.HTML / HULLOUFT.HTML) 단독 고속 빌드 및 직접 수정 반영 스크립트
 * ==============================================================================
 * [목적]
 * 1. 전체(index.html, pdf.html)를 다시 빌드하지 않고 오직 hulloutf.html 코드만
 *    수정하여 컴파일하거나, dist/hulloutf.html 코드를 직접 수정한 뒤 Tauri 앱에
 *    즉시 패키징할 수 있도록 지원합니다.
 * 2. 만약 dist/index.html 또는 dist/pdf.html이 아직 한 번도 빌드되지 않아
 *    존재하지 않는 경우에만 최초 1회 자동으로 보충 빌드합니다.
 * ==============================================================================
 */

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const args = process.argv.slice(2);

// --keep-dist-html 옵션: 사용자가 dist/hulloutf.html (또는 루트의 hulloutf.html)을 직접 수정했을 때
// Vite 재빌드로 덮어쓰지 않고 기존 수정본을 그대로 유지하여 Tauri 빌드에 사용합니다.
const keepDistHtml = args.includes('--keep-dist-html') || args.includes('--direct');

if (!fs.existsSync(distDir)) {
  fs.mkdirSync(distDir, { recursive: true });
}

const indexHtmlDist = path.join(distDir, 'index.html');
const pdfHtmlDist = path.join(distDir, 'pdf.html');
const hullOutfHtmlDist = path.join(distDir, 'hulloutf.html');
const hullOuftHtmlDist = path.join(distDir, 'hullouft.html');

console.log('\x1b[36m==================================================================\x1b[0m');
console.log('\x1b[33m   [HULLOUTF 단독 빌드 파이프라인] 선장 모듈 전용 빌드 실행\x1b[0m');
console.log('\x1b[36m==================================================================\x1b[0m');

// 1. 기존 index.html / pdf.html 존재 및 무결성 확인
let needRebuildIndex = !fs.existsSync(indexHtmlDist);
if (!needRebuildIndex && !keepDistHtml) {
  try {
    const appTsxPath = path.join(rootDir, 'src', 'App.tsx');
    if (fs.existsSync(appTsxPath)) {
      const appMtime = fs.statSync(appTsxPath).mtimeMs;
      const distMtime = fs.statSync(indexHtmlDist).mtimeMs;
      if (appMtime > distMtime) {
        needRebuildIndex = true;
      }
    }
    if (!needRebuildIndex) {
      const indexContent = fs.readFileSync(indexHtmlDist, 'utf8');
      const headCount = (indexContent.match(/<\/head>/gi) || []).length;
      const bodyCount = (indexContent.match(/<\/body>/gi) || []).length;
      if (headCount > 1 || bodyCount > 1) {
        needRebuildIndex = true;
      }
    }
  } catch {
    needRebuildIndex = true;
  }
}

if (needRebuildIndex) {
  console.log('\x1b[33m[알림] dist/index.html 생성 또는 메인 코어 변경사항 반영을 위해 빌드를 수행합니다...\x1b[0m');
  execSync('npx vite build', { cwd: rootDir, stdio: 'inherit' });
} else {
  console.log('\x1b[32m[보존] 기존 dist/index.html 유지 (재빌드 생략)\x1b[0m');
}

if (!fs.existsSync(pdfHtmlDist)) {
  console.log('\x1b[33m[알림] dist/pdf.html 파일이 없어 최초 1회 PDF 모듈 빌드를 수행합니다...\x1b[0m');
  execSync('npx vite build --config vite.pdf.config.ts', { cwd: rootDir, stdio: 'inherit' });
} else {
  console.log('\x1b[32m[보존] 기존 dist/pdf.html 유지 (재빌드 생략)\x1b[0m');
}

// 2. hulloutf.html 단독 빌드 또는 직접 수정본 반영
if (keepDistHtml && fs.existsSync(hullOutfHtmlDist)) {
  console.log('\x1b[35m[직접 수정 모드] dist/hulloutf.html 직접 수정본을 덮어쓰지 않고 그대로 패키징합니다.\x1b[0m');
} else {
  console.log('\x1b[36m[컴파일] vite.hulloutf.config.ts 를 사용하여 hulloutf.html 단독 빌드를 시작합니다...\x1b[0m');
  execSync('npx vite build --config vite.hulloutf.config.ts', { cwd: rootDir, stdio: 'inherit' });
}

// 3. Tauri 빌드 시 내보내기용 정적 스냅샷(<script id="offline-data-bundle">window.OFFLINE_DATA=...</script>)이
// dist/index.html 이나 dist/hulloutf.html 에 남아 있으면 서버 data.json 로드 대신 정적 스냅샷이 우선될 수 있으므로 자동 제거
function stripOfflineDataBundleFromDistHtml(htmlFilePath) {
  if (!fs.existsSync(htmlFilePath)) return;
  try {
    const raw = fs.readFileSync(htmlFilePath, 'utf8');
    const openMarker = '<script id="offline-data-bundle">';
    const closeMarker = '</script>';
    const headCloseIdx = raw.lastIndexOf('</head>');
    const searchStart = headCloseIdx !== -1 ? headCloseIdx : 0;
    const tail = raw.slice(searchStart);
    const startInTail = tail.indexOf(openMarker);
    if (startInTail !== -1) {
      const endInTail = tail.indexOf(closeMarker, startInTail + openMarker.length);
      if (endInTail !== -1) {
        const absStart = searchStart + startInTail;
        const absEnd = searchStart + endInTail + closeMarker.length;
        const cleaned = raw.slice(0, absStart) + raw.slice(absEnd);
        fs.writeFileSync(htmlFilePath, cleaned, 'utf8');
        console.log(`\x1b[33m[정제] ${path.basename(htmlFilePath)} 내 정적 OFFLINE_DATA 스냅샷 제거 완료 (실시간 서버 data.json 연동 보장)\x1b[0m`);
      }
    }
  } catch (e) {
    console.warn(`[경고] ${htmlFilePath} 정제 중 오류:`, e.message);
  }
}

stripOfflineDataBundleFromDistHtml(indexHtmlDist);
stripOfflineDataBundleFromDistHtml(hullOutfHtmlDist);

// 4. HULLOUFT.HTML / HULLOUTF.HTML 양방향 호환성 파일 동기화 복사
if (fs.existsSync(hullOutfHtmlDist)) {
  fs.copyFileSync(hullOutfHtmlDist, hullOuftHtmlDist);
  const sizeKb = (fs.statSync(hullOutfHtmlDist).size / 1024).toFixed(1);
  console.log(`\x1b[32m[완료] dist/hulloutf.html (및 dist/hullouft.html) 준비 완료 (${sizeKb} KB)\x1b[0m`);
} else {
  console.error('\x1b[31m[오류] dist/hulloutf.html 생성에 실패했습니다.\x1b[0m');
  process.exit(1);
}
