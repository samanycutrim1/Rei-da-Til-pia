Unicode true
ManifestDPIAware true
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"

!define APPNAME "Rei da Tilápia"
!define APPID "ReiDaTilapia"
!define EXE "ReiDaTilapia.exe"
!define VERSION "3.10.0"
!define WV2 "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APPID}"

Name "${APPNAME}"
Caption "${APPNAME} - Instalação"
OutFile "ReiDaTilapia_Instalador_v3.10.exe"
InstallDir "$PROGRAMFILES64\Rei da Tilapia"
InstallDirRegKey HKLM "Software\${APPID}" "InstallDir"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
SetCompressorDictSize 64
BrandingText "Rei da Tilápia - Bar e Gastronomia"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1046 "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=1046 "FileDescription" "Instalador do ${APPNAME} - Sistema de Gestão"
VIAddVersionKey /LANG=1046 "CompanyName" "Rei da Tilápia - Bar e Gastronomia"
VIAddVersionKey /LANG=1046 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1046 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1046 "LegalCopyright" "Rei da Tilápia"

!define MUI_ICON "static\favicon.ico"
!define MUI_UNICON "static\favicon.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "lateral.bmp"
!define MUI_UNWELCOMEFINISHPAGE_BITMAP "lateral.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_RIGHT
!define MUI_HEADERIMAGE_BITMAP "cabecalho.bmp"
!define MUI_ABORTWARNING

!define MUI_WELCOMEPAGE_TITLE "Bem-vindo ao ${APPNAME}"
!define MUI_WELCOMEPAGE_TEXT "Este assistente vai instalar o sistema de gestão do Rei da Tilápia: vendas, estoque, financeiro, cardápio digital, pedidos online e auditoria por câmeras.$\r$\n$\r$\nSe a versão antiga (janela preta) estiver aberta, feche-a antes de continuar.$\r$\n$\r$\nClique em Avançar para continuar."
; quando o próprio programa chama o instalador (/ATUALIZAR), só aparece a barra de progresso
Var Atualizando
!define MUI_PAGE_CUSTOMFUNCTION_PRE PularNaAtualizacao
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE PularNaAtualizacao
!insertmacro MUI_PAGE_DIRECTORY
!define MUI_PAGE_CUSTOMFUNCTION_PRE PularNaAtualizacao
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_TITLE "Instalação concluída"
!define MUI_FINISHPAGE_TEXT "O ${APPNAME} foi instalado.$\r$\n$\r$\nO programa fica com um ícone ao lado do relógio do Windows e inicia sozinho quando o computador liga.$\r$\n$\r$\nPrimeiro acesso: usuário admin, senha admin123 (ou importe os dados da versão anterior quando o programa perguntar)."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Abrir o ${APPNAME} agora"
!define MUI_FINISHPAGE_RUN_FUNCTION AbrirPrograma
!define MUI_FINISHPAGE_SHOWREADME "$INSTDIR\Manual.txt"
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Ver o manual"
!define MUI_FINISHPAGE_SHOWREADME_NOTCHECKED
!define MUI_PAGE_CUSTOMFUNCTION_PRE PularNaAtualizacao
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "PortugueseBR"

Function PularNaAtualizacao
  ${If} $Atualizando == 1
    Abort
  ${EndIf}
FunctionEnd

Function FecharPrograma
  ${If} $Atualizando == 1
    ; o programa está se encerrando sozinho: espera até 40 segundos
    StrCpy $1 0
    espera:
    nsExec::ExecToStack 'cmd /c tasklist /NH /FI "IMAGENAME eq ${EXE}" | find /I "${EXE}"'
    Pop $0
    Pop $2
    ${If} $0 != 0
      Return
    ${EndIf}
    Sleep 1000
    IntOp $1 $1 + 1
    IntCmp $1 40 0 espera 0
    ; sem /T: o instalador foi aberto pelo programa e não pode encerrar a si mesmo
    nsExec::Exec 'taskkill /IM "${EXE}" /F'
    Sleep 1500
    Return
  ${EndIf}
  nsExec::ExecToStack 'cmd /c tasklist /NH /FI "IMAGENAME eq ${EXE}" | find /I "${EXE}"'
  Pop $0
  ${If} $0 == 0
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "O ${APPNAME} está aberto e será fechado para continuar.$\r$\n$\r$\nOs celulares e pedidos online ficam fora do ar por alguns instantes." /SD IDOK IDOK +2
    Abort
    nsExec::Exec 'taskkill /IM "${EXE}" /F /T'
    Sleep 1500
  ${EndIf}
FunctionEnd

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Este programa precisa do Windows 10 ou 11 de 64 bits." /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
  StrCpy $Atualizando 0
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/ATUALIZAR" $R1
  ${IfNot} ${Errors}
    StrCpy $Atualizando 1
  ${EndIf}
  Call FecharPrograma
FunctionEnd

Function .onInstSuccess
  ${If} $Atualizando == 1
    Call AbrirPrograma
  ${EndIf}
FunctionEnd

Function AbrirPrograma
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${EXE}"'
FunctionEnd

Section "Programa ${APPNAME} (obrigatório)" SEC_PROG
  SectionIn RO
  ${If} $Atualizando == 1
    SetAutoClose true
  ${EndIf}
  SetShellVarContext all
  SetOutPath "$INSTDIR"
  RMDir /r "$INSTDIR\_internal"
  File /r "dist\ReiDaTilapia\*.*"
  File "Manual.txt"
  WriteUninstaller "$INSTDIR\Desinstalar.exe"
  WriteRegStr HKLM "Software\${APPID}" "InstallDir" "$INSTDIR"

  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
  CreateShortcut "$SMPROGRAMS\${APPNAME}\Manual do sistema.lnk" "$INSTDIR\Manual.txt"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\Desinstalar ${APPNAME}.lnk" "$INSTDIR\Desinstalar.exe"

  WriteRegStr HKLM "${UNINST}" "DisplayName" "${APPNAME} - Sistema de Gestão"
  WriteRegStr HKLM "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINST}" "Publisher" "Rei da Tilápia - Bar e Gastronomia"
  WriteRegStr HKLM "${UNINST}" "DisplayIcon" "$INSTDIR\${EXE}"
  WriteRegStr HKLM "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINST}" "UninstallString" '"$INSTDIR\Desinstalar.exe"'
  WriteRegDWORD HKLM "${UNINST}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINST}" "NoRepair" 1
  WriteRegDWORD HKLM "${UNINST}" "EstimatedSize" 38428

  DetailPrint "Liberando o acesso dos celulares no Firewall do Windows..."
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Rei da Tilapia"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Rei da Tilapia" dir=in action=allow program="$INSTDIR\${EXE}" enable=yes profile=any remoteip=localsubnet'
  nsExec::Exec 'netsh advfirewall firewall add rule name="Rei da Tilapia" dir=in action=allow protocol=TCP localport=8080 enable=yes profile=any remoteip=localsubnet'

  ; WebView2 (janela do programa)
  ReadRegStr $0 HKLM "SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\${WV2}" "pv"
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\${WV2}" "pv"
  ${EndIf}
  ${If} $0 == ""
  ${OrIf} $0 == "0.0.0.0"
    MessageBox MB_YESNO|MB_ICONINFORMATION "Falta o componente 'Microsoft Edge WebView2' (gratuito), usado para abrir a janela do programa.$\r$\n$\r$\nDeseja baixar agora? (Sem ele o sistema abre no navegador Edge.)" /SD IDNO IDNO +2
    ExecShell "open" "https://go.microsoft.com/fwlink/p/?LinkId=2124703"
  ${EndIf}
SectionEnd

Section "Atalho na Área de Trabalho" SEC_ATALHO
  SetShellVarContext all
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${EXE}" "" "$INSTDIR\${EXE}" 0
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_PROG} "O sistema completo: vendas, estoque, financeiro, cardápio, pedidos online e auditoria por câmeras."
  !insertmacro MUI_DESCRIPTION_TEXT ${SEC_ATALHO} "Cria o ícone do Rei da Tilápia na Área de Trabalho."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Function un.onInit
  SetRegView 64
  nsExec::ExecToStack 'cmd /c tasklist /NH /FI "IMAGENAME eq ${EXE}" | find /I "${EXE}"'
  Pop $0
  ${If} $0 == 0
    MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "O ${APPNAME} está aberto e será encerrado." /SD IDOK IDOK +2
    Abort
    nsExec::Exec 'taskkill /IM "${EXE}" /F /T'
    Sleep 1500
  ${EndIf}
FunctionEnd

Section "Uninstall"
  SetShellVarContext all
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  RMDir /r "$INSTDIR\_internal"
  Delete "$INSTDIR\${EXE}"
  Delete "$INSTDIR\Manual.txt"
  Delete "$INSTDIR\Desinstalar.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKLM "${UNINST}"
  DeleteRegKey HKLM "Software\${APPID}"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${APPID}"
  nsExec::Exec 'netsh advfirewall firewall delete rule name="Rei da Tilapia"'
  SetShellVarContext current
  MessageBox MB_YESNO|MB_ICONQUESTION|MB_DEFBUTTON2 "Apagar também os DADOS do sistema (vendas, produtos, usuários, fotos e backups)?$\r$\n$\r$\nRecomendado: NÃO (assim, se instalar de novo, tudo continua lá).$\r$\n$\r$\nPasta: $LOCALAPPDATA\${APPID}" /SD IDNO IDNO fim
    RMDir /r "$LOCALAPPDATA\${APPID}"
  fim:
SectionEnd
