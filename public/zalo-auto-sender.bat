@echo off
chcp 65001 >nul
title Tro Ly Zalo PC - 3TGE
powershell -STA -NoProfile -ExecutionPolicy Bypass -File "%~dp0zalo-auto-sender.ps1"
if %ERRORLEVEL% NEQ 0 (
    echo.
    echo Khong the khoi dong tro ly Zalo PC.
    pause
)
