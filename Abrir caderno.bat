@echo off
title Caderno de cifras
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js em https://nodejs.org e abra de novo.
  pause
  exit /b
)
node servidor.js
if errorlevel 1 pause
