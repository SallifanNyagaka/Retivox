Unicode true
!include "LogicLib.nsh"
!include "x64.nsh"

!define UninstallKey "Software\Microsoft\Windows\CurrentVersion\Uninstall\{D8AB7CE2-4E13-4F45-9C2A-59F771AA1201}_is1"
Name "Retivox"
OutFile "${OutputDir}\retivox-windows-x64-${AppVersion}-setup.exe"
InstallDir "$LOCALAPPDATA\Retivox"
RequestExecutionLevel user
SetCompressor zlib
Icon "..\runner\resources\app_icon.ico"
UninstallIcon "..\runner\resources\app_icon.ico"
VIProductVersion "${AppVersion}.${BuildNumber}"
VIAddVersionKey "ProductName" "Retivox"
VIAddVersionKey "CompanyName" "Retivox"
VIAddVersionKey "FileDescription" "Retivox Windows Installer"
VIAddVersionKey "FileVersion" "${AppVersion}"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "This installer requires 64-bit Windows."
    Abort
  ${EndIf}
  SetRegView 64
  SetShellVarContext current
FunctionEnd

Section
  SetOutPath "$INSTDIR"
  ClearErrors
  File "${SourceDir}\retivox_client.exe"
  File "${SourceDir}\*.dll"
  SetOutPath "$INSTDIR\data"
  File /r /x ".env" /x ".env.*" /x "*.jks" /x "*.keystore" /x "*.sqlite" /x "*.db" "${SourceDir}\data\*"
  IfErrors 0 +3
  MessageBox MB_OK|MB_ICONSTOP "Close Retivox and retry the upgrade."
  Abort
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKCU "${UninstallKey}" "DisplayName" "Retivox"
  WriteRegStr HKCU "${UninstallKey}" "DisplayVersion" "${AppVersion}"
  WriteRegStr HKCU "${UninstallKey}" "Publisher" "Retivox"
  WriteRegStr HKCU "${UninstallKey}" "DisplayIcon" "$INSTDIR\retivox_client.exe"
  WriteRegStr HKCU "${UninstallKey}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UninstallKey}" "UninstallString" '$\"$INSTDIR\Uninstall.exe$\"'
  WriteRegDWORD HKCU "${UninstallKey}" "NoModify" 1
  WriteRegDWORD HKCU "${UninstallKey}" "NoRepair" 1
  CreateShortcut "$DESKTOP\Retivox.lnk" "$INSTDIR\retivox_client.exe"
  CreateShortcut "$SMPROGRAMS\Retivox.lnk" "$INSTDIR\retivox_client.exe"
  IfFileExists "$SMPROGRAMS\Retivox\Retivox.lnk" 0 +2
  CreateShortcut "$SMPROGRAMS\Retivox\Retivox.lnk" "$INSTDIR\retivox_client.exe"
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  SetRegView 64
  Delete "$INSTDIR\retivox_client.exe"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$DESKTOP\Retivox.lnk"
  Delete "$SMPROGRAMS\Retivox.lnk"
  Delete "$SMPROGRAMS\Retivox\Retivox.lnk"
  RMDir "$SMPROGRAMS\Retivox"
  DeleteRegKey HKCU "${UninstallKey}"
  RMDir "$INSTDIR"
SectionEnd
