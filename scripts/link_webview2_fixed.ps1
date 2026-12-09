# ==============================================================================
# [오프라인] Microsoft WebView2 Fixed Version 로컬 폴더 연동 스크립트 (PowerShell)
# ==============================================================================
# 사용법:
#   .\scripts\link_webview2_fixed.ps1 -SourcePath "D:\OfflinePackages\126.0.2592.87"
#   또는 파라미터 없이 실행하여 대화형으로 경로 입력
# ==============================================================================

[CmdletBinding()]
param (
    [string]$SourcePath,
    [switch]$UseLink = $false
)

$ErrorActionPreference = "Stop"

$ProjectRoot = Resolve-Path "$PSScriptRoot\.."
$TargetDir = Join-Path $ProjectRoot "src-tauri\WebView2FixedRuntime"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " [오프라인 WebView2 Fixed Version 로컬 폴더 연동 도구] " -ForegroundColor Yellow
Write-Host " 대상 경로 (Target) : $TargetDir" -ForegroundColor Gray
Write-Host "==========================================================" -ForegroundColor Cyan

if (-not $SourcePath) {
    Write-Host ""
    Write-Host "보관 중인 WebView2 Fixed Version 폴더 경로를 입력하세요:" -ForegroundColor White
    Write-Host "(예: D:\OfflinePackages\126.0.2592.87)" -ForegroundColor DarkGray
    $SourcePath = Read-Host "폴더 경로"
}

$SourcePath = $SourcePath.Trim('"')

if (-not (Test-Path $SourcePath)) {
    Write-Error "[오류] 지정한 경로가 존재하지 않습니다: $SourcePath"
    exit 1
}

# 2중 중첩 폴더 검사 (msedgewebview2.exe 위치 확인)
$ActualSrc = $SourcePath
$DirectExe = Join-Path $SourcePath "msedgewebview2.exe"

if (-not (Test-Path $DirectExe)) {
    $SubWithExe = Get-ChildItem -Path $SourcePath -Directory | Where-Object {
        Test-Path (Join-Path $_.FullName "msedgewebview2.exe")
    } | Select-Object -First 1

    if ($SubWithExe) {
        Write-Host "[감지] 하위 폴더에서 런타임 파일 발견: $($SubWithExe.FullName)" -ForegroundColor Yellow
        $ActualSrc = $SubWithExe.FullName
    } else {
        Write-Warning "[주의] 지정한 폴더 내에서 msedgewebview2.exe를 찾지 못했습니다. 올바른 Fixed Version 폴더인지 확인해주세요."
    }
}

if (-not (Test-Path $TargetDir)) {
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

if ($UseLink) {
    Write-Host "[연결 방식: 심볼릭 링크(Junction)] 디스크 용량 절약 및 즉시 연동" -ForegroundColor Green
    if (Test-Path $TargetDir) { Remove-Item -Path $TargetDir -Recurse -Force }
    cmd /c mklink /J "$TargetDir" "$ActualSrc"
} else {
    Write-Host "[복사 방식] 파일 일괄 복사 중 (약 300MB, 수 초 소요)..." -ForegroundColor White
    Copy-Item -Path "$ActualSrc\*" -Destination $TargetDir -Recurse -Force
}

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host " [완료] Fixed Version 폴더가 정상 배치되었습니다!" -ForegroundColor Green
Write-Host " 위치: $TargetDir" -ForegroundColor Cyan
Write-Host ""
Write-Host " 다음 명령어로 Fixed Version 내장 빌드를 진행하세요:" -ForegroundColor White
Write-Host "   npm run tauri:build:fixed" -ForegroundColor Yellow
Write-Host "==========================================================" -ForegroundColor Green
