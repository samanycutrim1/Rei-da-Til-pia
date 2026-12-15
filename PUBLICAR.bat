@echo off
chcp 65001 >nul
cd /d "%~dp0"
title Publicar alteracoes - Rei da Tilapia
echo ============================================
echo   PUBLICAR ALTERACOES (envia para o GitHub)
echo ============================================
echo.

where git >nul 2>nul
if errorlevel 1 (
  echo ERRO: o Git nao esta instalado. Baixe em https://git-scm.com/download/win
  pause
  exit /b 1
)

echo Baixando as ultimas alteracoes do GitHub...
git pull --no-edit
if errorlevel 1 (
  echo.
  echo ERRO ao baixar. Resolva o aviso acima e tente de novo.
  pause
  exit /b 1
)

git add -A
git diff --cached --quiet
if not errorlevel 1 (
  echo.
  echo Nao ha nenhuma alteracao nova para publicar.
  pause
  exit /b 0
)

echo.
echo Arquivos alterados:
git status --short
echo.
set "MSG="
set /p MSG=Descreva o que mudou ^(ou so aperte Enter^): 
if "%MSG%"=="" set "MSG=Atualizacao %date% %time:~0,5%"

git commit -m "%MSG%"
if errorlevel 1 (
  echo.
  echo ERRO ao salvar as alteracoes.
  pause
  exit /b 1
)

git push
if errorlevel 1 (
  echo.
  echo ERRO ao enviar. Verifique a internet e o login do GitHub e tente de novo.
  pause
  exit /b 1
)

echo.
echo ============================================
echo   PRONTO! Alteracoes enviadas ao GitHub.
echo   O site atualiza sozinho em poucos minutos.
echo ============================================
pause
