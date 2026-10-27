@echo off
title AdegaFlow SaaS + MongoDB 7.0 Server
echo ========================================================
echo   INICIANDO MONGODB 7.0 E ADEGAFLOW SAAS...
echo ========================================================

set PATH=C:\Program Files\nodejs;C:\Program Files\Git\cmd;%PATH%
cd /d "C:\Users\Computador\.gemini\antigravity\scratch\adegaflow"

if not exist "C:\Users\Computador\.gemini\antigravity\scratch\mongodb-data" mkdir "C:\Users\Computador\.gemini\antigravity\scratch\mongodb-data"

start "MongoDB 7.0 Server" /MIN "C:\Users\Computador\.gemini\antigravity\scratch\mongodb-win32\bin\mongod.exe" --dbpath "C:\Users\Computador\.gemini\antigravity\scratch\mongodb-data" --bind_ip 127.0.0.1 --port 27017

timeout /t 2 /nobreak >nul
echo MongoDB 7.0 ativo em mongodb://127.0.0.1:27017/adegaflow
echo Iniciando AdegaFlow em http://localhost:3000 ...
npm run dev
