@echo off
chcp 65001 >nul
title Tauri Build Mode Selector

node "%~dp0scripts\select_build.cjs"
if %ERRORLEVEL% neq 0 (
    echo.
    echo 빌드가 중단되었습니다.
    pause
)
