@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul
pushd "%~dp0"
if not defined ZIG_EXE set "ZIG_EXE=zig.exe"
"%ZIG_EXE%" version >nul 2>&1
if errorlevel 1 (
  echo 找不到 Zig。请先把 ZIG_EXE 指向解压后的 zig.exe，已验证版本为 0.14.1。
  popd
  exit /b 1
)
if not exist build mkdir build
if not defined ZIG_GLOBAL_CACHE_DIR set "ZIG_GLOBAL_CACHE_DIR=%CD%\build\global"
if not defined ZIG_LOCAL_CACHE_DIR set "ZIG_LOCAL_CACHE_DIR=%CD%\build\local"
set "CFLAGS=-std=c++17 -Os -fno-exceptions -fno-rtti -ffunction-sections -Wl,--gc-sections -s"
set "LIBS=-luser32 -lshell32 -lgdi32 -lole32 -loleaut32 -ldwmapi"
pushd src
"%ZIG_EXE%" rc /fo ..\build\qr.res QuotaRing.rc
set "RESULT=%ERRORLEVEL%"
popd
if not "%RESULT%"=="0" goto failed
"%ZIG_EXE%" cc %CFLAGS% -Wl,--subsystem,windows src\main.cpp build\qr.res -o build\QuotaRing.exe %LIBS%
if errorlevel 1 goto failed
echo 已构建 build\QuotaRing.exe
if /i not "%~1"=="test" goto success
set "T=build\test-%RANDOM%-%RANDOM%"
mkdir "%T%" || goto failed
"%ZIG_EXE%" cc %CFLAGS% tests\quota_test.cpp -o "%T%\quota_test.exe" || goto failed
"%ZIG_EXE%" cc %CFLAGS% tests\paint_test.cpp -luser32 -lgdi32 -o "%T%\paint_test.exe" || goto failed
"%ZIG_EXE%" cc %CFLAGS% tests\session_test.cpp %LIBS% -o "%T%\session_test.exe" || goto failed
"%ZIG_EXE%" cc %CFLAGS% tests\probe.cpp %LIBS% -o "%T%\probe.exe" || goto failed
"%ZIG_EXE%" cc %CFLAGS% tests\uia_test.cpp %LIBS% -o "%T%\uia_test.exe" || goto failed
"%ZIG_EXE%" cc %CFLAGS% tests\startup_test.cpp -o "%T%\startup_test.exe" %LIBS% || goto failed
"%T%\startup_test.exe" || goto failed
"%T%\quota_test.exe" || goto failed
"%T%\paint_test.exe" "%T%\preview.bmp" || goto failed
"%T%\session_test.exe" absent || goto failed
"%T%\session_test.exe" || goto failed
"%T%\uia_test.exe" || goto failed
echo 离线测试完成，预览和只读探针位于 %T%。
:success
popd
exit /b 0
:failed
echo 构建或自测失败，请检查前面的输出。
popd
exit /b 1
