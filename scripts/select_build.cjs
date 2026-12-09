#!/usr/bin/env node

/**
 * ==============================================================================
 * 대화형 Tauri 빌드 모드 선택기 (Build Mode Selector)
 * ==============================================================================
 * 평상시에는 가볍고 빠르게 Fixed Version 없이 빌드하고,
 * 필요할 때만 사내 폐쇄망 배포용 Fixed Version을 포함하여 빌드할 수 있도록 선택합니다.
 * ==============================================================================
 */

const readline = require('readline');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const fixedRuntimePath = path.resolve(__dirname, '../src-tauri/WebView2FixedRuntime');
const hasFixedDir = fs.existsSync(fixedRuntimePath) && fs.readdirSync(fixedRuntimePath).some(f => f.endsWith('.exe') || f.endsWith('.dll'));

console.clear();
console.log('\x1b[36m==================================================================\x1b[0m');
console.log('\x1b[33m         요구조건 관리 플랫폼 - Tauri 빌드 모드 선택기\x1b[0m');
console.log('\x1b[36m==================================================================\x1b[0m');
console.log('현재 로컬 Fixed Version 상태: ' + (hasFixedDir ? '\x1b[32m[준비 완료]\x1b[0m' : '\x1b[31m[미배치 - 평상시 빌드만 가능]\x1b[0m'));
console.log('');
console.log(' \x1b[1m[1] 평상시 표준 빌드 (경량 / 빠른 빌드)\x1b[0m');
console.log('     - 특징: Fixed Version 미포함, 바이너리 크기 약 30MB');
console.log('     - 용도: 일상적인 개발, 기능 테스트, 일반 PC 배포');
console.log('     - 명령: npm run tauri:build');
console.log('');
console.log(' \x1b[1m[2] 사내 폐쇄망 배포용 빌드 (Fixed Version 내장형)\x1b[0m');
console.log('     - 특징: Fixed Version 포함, 바이너리 크기 약 200MB');
console.log('     - 용도: 인터넷 차단 PC, 일반 사용자(Non-Admin) PC, 오프라인 100% 실행 보장');
console.log('     - 명령: npm run tauri:build:fixed');
console.log('');
console.log(' \x1b[1m[3] 선장(HULLOUTF.HTML) 코드 단독 컴파일 + Tauri 고속 빌드\x1b[0m');
console.log('     - 특징: index.html/pdf.html 재빌드 생략, 선장(hulloutf.html)만 단독 컴파일 후 Tauri 패키징');
console.log('     - 명령: npm run tauri:build:hulloutf');
console.log('');
console.log(' \x1b[1m[4] 선장(dist/hulloutf.html) 단일 HTML 직접 수정본 Tauri 즉시 빌드\x1b[0m');
console.log('     - 특징: dist/hulloutf.html 코드를 직접 수정한 상태 그대로 덮어쓰지 않고 Tauri 패키징');
console.log('     - 명령: npm run tauri:build:hulloutf:direct');
console.log('');
console.log(' \x1b[1m[5] 선장(HULLOUTF.HTML) 단일 HTML 파일만 단독 빌드 (dist/hulloutf.html 갱신)\x1b[0m');
console.log('     - 명령: npm run build:hulloutf');
console.log('');
console.log(' \x1b[1m[6] 로컬 개발 모드 실행 (tauri dev)\x1b[0m');
console.log(' \x1b[1m[0] 취소 및 종료\x1b[0m');
console.log('\x1b[36m------------------------------------------------------------------\x1b[0m');

rl.question('실행할 모드의 번호를 입력하세요 (기본값: 1): ', (answer) => {
  const choice = answer.trim() || '1';
  rl.close();

  let args = [];

  if (choice === '1') {
    console.log('\n\x1b[32m>> [1번 선택] 평상시 표준 경량 빌드를 시작합니다...\x1b[0m\n');
    args = ['run', 'tauri:build'];
  } else if (choice === '2') {
    if (!hasFixedDir) {
      console.log('\n\x1b[33m[주의] src-tauri/WebView2FixedRuntime 폴더에 런타임 파일이 없습니다.\x1b[0m');
      console.log('scripts/link_webview2_fixed.bat 을 통해 먼저 오프라인 폴더를 배치해주세요.\n');
    }
    console.log('\n\x1b[32m>> [2번 선택] Fixed Version 포함 사내 폐쇄망 빌드를 시작합니다...\x1b[0m\n');
    args = ['run', 'tauri:build:fixed'];
  } else if (choice === '3') {
    console.log('\n\x1b[32m>> [3번 선택] 선장(HULLOUTF.HTML) 단독 컴파일 및 Tauri 고속 빌드를 시작합니다...\x1b[0m\n');
    args = ['run', 'tauri:build:hulloutf'];
  } else if (choice === '4') {
    console.log('\n\x1b[32m>> [4번 선택] dist/hulloutf.html 직접 수정본 유지 Tauri 즉시 빌드를 시작합니다...\x1b[0m\n');
    args = ['run', 'tauri:build:hulloutf:direct'];
  } else if (choice === '5') {
    console.log('\n\x1b[32m>> [5번 선택] 선장(dist/hulloutf.html) 단일 HTML 단독 빌드를 시작합니다...\x1b[0m\n');
    args = ['run', 'build:hulloutf'];
  } else if (choice === '6') {
    console.log('\n\x1b[32m>> [6번 선택] 로컬 개발 모드(tauri dev)를 실행합니다...\x1b[0m\n');
    args = ['run', 'tauri:dev'];
  } else {
    console.log('\n빌드가 취소되었습니다.');
    process.exit(0);
  }

  const isWindows = process.platform === 'win32';
  const child = spawn(isWindows ? 'npm.cmd' : 'npm', args, { stdio: 'inherit' });

  child.on('exit', (code) => {
    process.exit(code || 0);
  });
});
