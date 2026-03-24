@echo off
title PermaScribe Shutdown
echo.
echo  Stopping PermaScribe services...
echo.
taskkill /F /FI "WINDOWTITLE eq PermaScribe Server" >nul 2>&1
taskkill /F /FI "WINDOWTITLE eq PermaScribe ngrok" >nul 2>&1
taskkill /F /IM ngrok.exe >nul 2>&1
echo  Done. All PermaScribe services stopped.
echo.
pause
