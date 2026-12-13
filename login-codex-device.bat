@echo off
title Iniciar sesion con codigo de dispositivo para Codex
color 0B
echo ======================================================
echo    Iniciar sesion con codigo de dispositivo para Codex
echo ======================================================
echo.
echo Sigue las instrucciones y usa el codigo mostrado en el navegador.
echo No cierres esta ventana hasta que Codex confirme el resultado.
echo.
call npx @openai/codex login --device-auth
echo.
echo ======================================================
echo Si el inicio de sesion fue exitoso, vuelve al panel web.
echo ======================================================
pause
