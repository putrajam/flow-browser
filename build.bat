@echo off
rem Pakai: build.bat [argumen cargo], bawaan: build --release
call "D:\VSBuildTools\VC\Auxiliary\Build\vcvars64.bat" >nul 2>&1
set CARGO_HOME=D:\rust\cargo
set RUSTUP_HOME=D:\rust\rustup
cd /d "%~dp0"
if "%~1"=="" (D:\rust\cargo\bin\cargo.exe build --release) else (D:\rust\cargo\bin\cargo.exe %*)
