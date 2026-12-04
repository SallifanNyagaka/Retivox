#define MyAppName "Retivox"
#define MyAppPublisher "Retivox"
#ifndef MyAppVersion
  #define MyAppVersion "0.1.0"
#endif
#ifndef SourceDir
  #define SourceDir "..\..\build\windows\x64\runner\Release"
#endif
#ifndef OutputDir
  #define OutputDir "..\..\dist\windows"
#endif

[Setup]
AppId={{D8AB7CE2-4E13-4F45-9C2A-59F771AA1201}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Retivox
DefaultGroupName=Retivox
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=retivox-windows-x64-{#MyAppVersion}-setup
SetupIconFile=..\runner\resources\app_icon.ico
UninstallDisplayIcon={app}\retivox_client.exe
Uninstallable=yes
CloseApplications=no
RestartApplications=no
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\Retivox"; Filename: "{app}\retivox_client.exe"
Name: "{autodesktop}\Retivox"; Filename: "{app}\retivox_client.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\retivox_client.exe"; Description: "Launch Retivox"; Flags: postinstall nowait skipifsilent
