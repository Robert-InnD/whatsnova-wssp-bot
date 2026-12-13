@echo off
title Iniciar Sesion en ChatGPT (OpenClaw)
color 0A
echo ======================================================
echo    Conectando con ChatGPT via OpenClaw
echo ======================================================
echo.
echo Abriendo navegador para iniciar sesion...
echo Si tu navegador no abre automaticamente, copia el enlace que aparezca abajo.
echo.
if exist "%APPDATA%\npm\openclaw.cmd" (
  call "%APPDATA%\npm\openclaw.cmd" models auth login --provider openai --force %*
) else (
  call openclaw models auth login --provider openai --force %*
)
echo.
echo ======================================================
echo Si se completo exitosamente, ya puedes cerrar esta ventana.
echo ======================================================
pause
