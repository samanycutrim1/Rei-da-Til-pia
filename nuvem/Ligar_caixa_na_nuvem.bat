@echo off
rem Liga o computador do caixa ao sistema que roda na nuvem (so a impressao e a janela ficam aqui).
chcp 65001 >nul
setlocal
set "PASTA=%LOCALAPPDATA%\ReiDaTilapia"
if not exist "%PASTA%" mkdir "%PASTA%"
echo.
echo  Endereco do sistema (Enter para https://reidatilapia.com.br):
set "URL=https://reidatilapia.com.br"
set /p URL=" > "
if "%URL%"=="" set "URL=https://reidatilapia.com.br"
echo.
echo  Cole a CHAVE DE IMPRESSAO (no sistema: Sistema e backup ^> Impressora de comandas ^> Gerar chave):
set /p CHAVE=" > "
if "%CHAVE%"=="" (echo Chave vazia. Nada foi salvo. & pause & exit /b 1)
> "%PASTA%\nuvem.json" echo {"url": "%URL%", "chave": "%CHAVE%"}
echo.
echo  Pronto! Feche o Rei da Tilapia (icone ao lado do relogio ^> Sair) e abra de novo.
echo  Para voltar ao modo antigo (sistema neste computador), apague: %PASTA%\nuvem.json
echo.
pause
