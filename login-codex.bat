@echo off
title Iniciar sesion con ChatGPT para Codex
color 0A
echo ======================================================
echo    Iniciar sesion con ChatGPT para el bot de WhatsApp
echo ======================================================
echo.
echo Se abrira el navegador para completar el inicio de sesion.
echo No cierres esta ventana hasta que Codex confirme el resultado.
echo.
call npx @openai/codex login
echo.
echo ======================================================
echo Si el inicio de sesion fue exitoso, vuelve al panel web.
echo ======================================================
pause
