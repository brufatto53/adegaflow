@echo off
title AdegaFlow - Agente Conector de Caixa Fisico (Windows)
cd /d "%~dp0"
echo ====================================================================
echo   ADEGAFLOW - SERVICO CONECTOR DO CAIXA FISICO (TEMPO REAL)
echo ====================================================================
echo Monitorando vendas exportadas na pasta: pos-outbox\pending
echo Pressione CTRL+C para encerrar.
echo.
node scripts/pos-bridge-agent.mjs
pause
