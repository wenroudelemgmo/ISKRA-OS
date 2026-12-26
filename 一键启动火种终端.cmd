@echo off
chcp 65001 >nul
setlocal EnableExtensions
title 火种终端 // ISKRA-OS 一键启动

cd /d "%~dp0"

echo ==================================================
echo   火种终端 // ISKRA-OS  一键启动
echo   工作目录: %CD%
echo ==================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  where bun >nul 2>&1
  if errorlevel 1 (
    echo [错误] 未检测到 Node.js 或 Bun，请先安装 Node.js ^(建议 v20+^) 或 Bun。
    echo.
    pause
    exit /b 1
  )
  set "RUNTIME=bun"
) else (
  set "RUNTIME=node"
)

if not exist "node_modules\vite\bin\vite.js" (
  echo [1/3] 首次运行，正在安装依赖...
  where bun >nul 2>&1
  if not errorlevel 1 (
    call bun install
  ) else (
    call npm install
  )
  if errorlevel 1 (
    echo.
    echo [错误] 依赖安装失败，请检查网络或包管理器配置。
    pause
    exit /b 1
  )
) else (
  echo [1/3] 依赖已就绪。
)

if not exist "data\events\events_compiled.json" (
  echo [2/3] 未检测到编译后事件库，正在编译事件总表...
  if "%RUNTIME%"=="bun" (
    bun scripts\compile-events.mjs
  ) else (
    node scripts\compile-events.mjs
  )
  if errorlevel 1 (
    echo.
    echo [错误] 事件总表编译失败。
    pause
    exit /b 1
  )
) else (
  echo [2/3] 事件库已就绪。
)

echo [3/3] 正在启动本地服务并自动打开浏览器 ^(按 Ctrl+C 可停止服务^)...
echo.

if "%RUNTIME%"=="bun" (
  bun run dev -- --host 127.0.0.1 --port 5173 --open
) else (
  node ".\node_modules\vite\bin\vite.js" --host 127.0.0.1 --port 5173 --open
)

set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
  echo.
  echo [提示] 服务已退出 ^(退出码: %EXIT_CODE%^)。
  pause
)
exit /b %EXIT_CODE%
