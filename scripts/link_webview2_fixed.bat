@echo off
chcp 65001 >nul
echo ==============================================================================
echo  [오프라인] Microsoft WebView2 Fixed Version 로컬 폴더 연결 스크립트
echo ==============================================================================
echo.
echo  오프라인 개발 환경에 이미 보관 중인 Fixed Version 런타임 폴더를
echo  Tauri 빌드 표준 위치(src-tauri\WebView2FixedRuntime)로 연결 또는 복사합니다.
echo.

set TARGET_DIR=%~dp0..\src-tauri\WebView2FixedRuntime

set SOURCE_DIR=%1
if "%SOURCE_DIR%"=="" (
    echo [안내] 보관 중인 WebView2 Fixed Version 폴더의 전체 경로를 입력하세요.
    echo (예: D:\OfflinePackages\126.0.2592.87 또는 D:\Tools\Microsoft.WebView2.FixedVersion...)
    echo.
    set /p SOURCE_DIR="폴더 경로 입력: "
)

:: 따옴표 제거
set SOURCE_DIR=%SOURCE_DIR:"=%

if not exist "%SOURCE_DIR%" (
    echo [오류] 지정한 폴더가 존재하지 않습니다: "%SOURCE_DIR%"
    pause
    exit /b 1
)

:: 2중 하위 폴더 여부 검사
set ACTUAL_SRC=%SOURCE_DIR%
if not exist "%SOURCE_DIR%\msedgewebview2.exe" (
    for /d %%D in ("%SOURCE_DIR%\*") do (
        if exist "%%D\msedgewebview2.exe" (
            set ACTUAL_SRC=%%D
            echo [감지] 하위 폴더에서 실행파일 발견: %%D
        )
    )
)

if not exist "%TARGET_DIR%" (
    mkdir "%TARGET_DIR%"
)

echo.
echo [1/2] 대상 폴더로 파일 복사 중...
echo 원본: "%ACTUAL_SRC%"
echo 대상: "%TARGET_DIR%"
echo.

xcopy "%ACTUAL_SRC%\*" "%TARGET_DIR%\" /E /I /H /Y /Q

if %ERRORLEVEL% equ 0 (
    echo.
    echo ==============================================================================
    echo  [성공] WebView2 Fixed Version 배치가 완료되었습니다!
    echo.
    echo  이제 다음 명령어로 Fixed Version 내장 빌드를 진행할 수 있습니다:
    echo    npm run tauri:build:fixed
    echo ==============================================================================
) else (
    echo [오류] 복사 중 오류가 발생했습니다.
)

pause
