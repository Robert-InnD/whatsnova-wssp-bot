@echo off
title Detener WhatsApp Bot + Codex OAuth
cd /d "%~dp0"
echo Cerrando el bot (puerto 3000) y el proxy OAuth (puerto 10531)...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$ports = 3000,10531; foreach ($port in $ports) { $listener = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1; if ($listener) { Stop-Process -Id $listener.OwningProcess -Force; Write-Host ('Puerto ' + $port + ' liberado.') } else { Write-Host ('Puerto ' + $port + ' ya estaba libre.') } }"
echo.
echo Listo.
pause
