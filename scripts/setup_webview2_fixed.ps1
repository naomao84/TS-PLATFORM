# ==============================================================================
# Microsoft Edge WebView2 Fixed Version Runtime 자동 다운로드 및 구성 스크립트 (Windows PowerShell)
# ==============================================================================
# 사용법:
#   PowerShell 관리자 또는 일반 터미널에서 실행:
#   .\scripts\setup_webview2_fixed.ps1
#
# 동작:
#   1. Microsoft 공식 CDN에서 안정적인 WebView2 Fixed Version Runtime (.cab) 다운로드
#   2. src-tauri/WebView2FixedRuntime 디렉토리에 압축 해제
#   3. tauri.conf.json의 fixedRuntime 경로와 즉시 연동되도록 배치
# ==============================================================================

[CmdletBinding()]
param (
    # 특정 고정 버전을 지정하지 않을 경우 기본 안정화 버전 사용 (Edge v126+)
    [string]$Version = "126.0.2592.87",
    [string]$Arch = "x64"
)

$ErrorActionPreference = "Stop"

$ProjectRoot = Resolve-Path "$PSScriptRoot\.."
$TargetDir = Join-Path $ProjectRoot "src-tauri\WebView2FixedRuntime"
$TempCab = Join-Path $ProjectRoot "src-tauri\temp_webview2.cab"
$ExtractTemp = Join-Path $ProjectRoot "src-tauri\temp_extracted"

Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host " [WebView2 Fixed Version Runtime Setup] " -ForegroundColor Yellow
Write-Host " Target Version : $Version ($Arch)" -ForegroundColor Gray
Write-Host " Destination    : $TargetDir" -ForegroundColor Gray
Write-Host "==========================================================" -ForegroundColor Cyan

# 1. 대상 디렉토리 준비
if (Test-Path $TargetDir) {
    Write-Host "[1/4] 기존 디렉토리 확인: $TargetDir" -ForegroundColor White
} else {
    Write-Host "[1/4] 새 디렉토리 생성: $TargetDir" -ForegroundColor White
    New-Item -ItemType Directory -Path $TargetDir -Force | Out-Null
}

# 2. 다운로드 URL 구성 (Microsoft 공식 CDN)
$DownloadUrl = "https://msedge.sf.dl.delivery.mp.microsoft.com/filestreamingservice/files/a24e930f-4886-4447-97d8-19efbda0be15/Microsoft.WebView2.FixedVersionRuntime.$Version.$Arch.cab"
# 백업 일반 URL 형식:
$AltUrl = "https://go.microsoft.com/fwlink/p/?LinkId=2124703"

Write-Host "[2/4] Microsoft CDN에서 Fixed Version Runtime 다운로드 중..." -ForegroundColor White
Write-Host "      URL: $DownloadUrl" -ForegroundColor DarkGray

try {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $DownloadUrl -OutFile $TempCab -UseBasicParsing
    Write-Host "      다운로드 완료: $TempCab" -ForegroundColor Green
} catch {
    Write-Warning "직접 CDN 다운로드 실패. 공식 WebView2 Fixed Version 다운로드 페이지를 열어 직접 다운로드할 수 있습니다:"
    Write-Warning "https://developer.microsoft.com/en-us/microsoft-edge/webview2/#download-section"
    Write-Host "다운로드 후 '$TargetDir' 폴더에 압축 해제된 파일들을 넣어주시면 됩니다." -ForegroundColor Yellow
    exit 1
}

# 3. CAB 압축 해제 (expand 명령 활용)
Write-Host "[3/4] CAB 아카이브 압축 해제 중 (시간이 다소 소요될 수 있습니다)..." -ForegroundColor White
if (Test-Path $ExtractTemp) { Remove-Item -Path $ExtractTemp -Recurse -Force }
New-Item -ItemType Directory -Path $ExtractTemp -Force | Out-Null

expand $TempCab -F:* $ExtractTemp | Out-Null

# 추출된 파일 중 실제 런타임 폴더 이동
$InnerFolder = Get-ChildItem -Path $ExtractTemp | Where-Object { $_.PSIsContainer } | Select-Object -First 1

if ($InnerFolder) {
    Copy-Item -Path "$($InnerFolder.FullName)\*" -Destination $TargetDir -Recurse -Force
} else {
    Copy-Item -Path "$ExtractTemp\*" -Destination $TargetDir -Recurse -Force
}

# 4. 임시 파일 정리
Write-Host "[4/4] 임시 다운로드 파일 정리 중..." -ForegroundColor White
if (Test-Path $TempCab) { Remove-Item -Path $TempCab -Force }
if (Test-Path $ExtractTemp) { Remove-Item -Path $ExtractTemp -Recurse -Force }

Write-Host ""
Write-Host "==========================================================" -ForegroundColor Green
Write-Host " [성공] WebView2 Fixed Version Runtime 구성이 완료되었습니다!" -ForegroundColor Green
Write-Host " 이제 'npm run tauri build' 실행 시 Fixed Version이 내장됩니다." -ForegroundColor Cyan
Write-Host "==========================================================" -ForegroundColor Green
