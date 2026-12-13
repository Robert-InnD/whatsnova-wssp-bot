@echo off
title Iniciar Sesion con Codigo de Dispositivo (OpenClaw)
color 0B
echo ======================================================
echo    Conectando con ChatGPT via Device Code
echo ======================================================
echo.
echo Obteniendo codigo de dispositivo...
echo.
if exist "%APPDATA%\npm\openclaw.cmd" (
  call "%APPDATA%\npm\openclaw.cmd" models auth login --provider openai --force --device-code
) else (
  call openclaw models auth login --provider openai --force --device-code
)
echo.
echo ======================================================
echo Si se completo exitosamente, ya puedes cerrar esta ventana.
echo ======================================================
pause
