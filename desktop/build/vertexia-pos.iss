; Vertexia POS — Inno Setup Installer Script (v1.0.3)
#define MyAppName "Fresh Sip POS"
#define MyAppPublisher "Vertexia"
#define MyAppExeName "Fresh Sip POS.exe"
#define MyPackageDir AddBackslash(SourcePath) + "..\dist\win-unpacked"
#define MyAppExePath MyPackageDir + "\" + MyAppExeName

#if !FileExists(MyAppExePath)
  #error "Desktop package missing. Run electron-builder --win --dir from desktop first."
#endif
#if !FileExists(MyPackageDir + "\resources\frontend\index.html") || !FileExists(MyPackageDir + "\resources\server\dist\index.js")
  #error "Desktop package is incomplete (frontend/server missing)."
#endif
#if !FileExists(MyPackageDir + "\resources\server\node_modules\prisma\build\index.js") || !FileExists(MyPackageDir + "\resources\server\desktop-license.json")
  #error "Prisma CLI or desktop-license.json missing from packaged server."
#endif

#define MyAppVersion GetStringFileInfo(MyAppExePath, "FileVersion")
#define MyBinaryVersion GetVersionNumbersString(MyAppExePath)
#if MyAppVersion == ""
  #define MyAppVersion "1.0.3"
#endif

[Setup]
AppId={{8F3B2E91-4C1A-4D72-9E5B-2A7C6F1D9B30}
AppName={#MyAppName}
LicenseFile=license.txt
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL=https://vertexiaagency.com
AppSupportURL=https://vertexiaagency.com
VersionInfoVersion={#MyBinaryVersion}
VersionInfoCompany={#MyAppPublisher}
VersionInfoDescription={#MyAppName} Installer
DefaultDirName={autopf}\{#MyAppName}
DefaultGroupName={#MyAppName}
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
DisableProgramGroupPage=yes
OutputDir=..\dist-inno
OutputBaseFilename=Fresh Sip POS Setup 1.0.3
Compression=lzma
SolidCompression=yes
WizardStyle=modern
SetupIconFile=..\assets\icon.ico
WizardImageFile=vertexia-wizard.bmp
WizardSmallImageFile=vertexia-small.bmp
UninstallDisplayIcon={app}\{#MyAppExeName}
UninstallDisplayName={#MyAppName}
CloseApplications=yes
CloseApplicationsFilter=*.exe,*.dll,*.node
RestartApplications=no
SetupLogging=yes

[Files]
Source: "{#MyPackageDir}\*"; DestDir: "{app}"; Excludes: ".env,.env.*,*.pem,resources\server\data\*,resources\server\backups\*"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; WorkingDir: "{app}"

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "Launch {#MyAppName}"; WorkingDir: "{app}"; Flags: nowait postinstall skipifsilent

[Code]
var
  PublisherLabel: TNewStaticText;

procedure InitializeWizard;
begin
  PublisherLabel := TNewStaticText.Create(WizardForm);
  PublisherLabel.Parent := WizardForm;
  PublisherLabel.Caption := 'Powered by {#MyAppPublisher}';
  PublisherLabel.Left := ScaleX(8);
  PublisherLabel.Top := WizardForm.ClientHeight - ScaleY(20);
  PublisherLabel.Font.Color := clGray;
  PublisherLabel.Font.Size := 8;
end;
