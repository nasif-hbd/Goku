; The installer for Windows. It puts the program on the PC for the person who is logged in, so it needs no
; administrator, with an icon on the desktop and in the Start menu, and in Windows' list of apps to remove it again.
; build.sh runs it and says where the icon and the picture are: makensis -DICON=... -DPICTURE=... setup.nsi

Unicode true
!include MUI2.nsh

!define APP "Holy Glow Up"
; What the first version was called. It goes when this one comes; the folder and the entry below stay the same.
!define EARLIER "his & her 180"
!define REMOVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\his-her-180"

Name "${APP}"
OutFile holy-glow-up-setup.exe
InstallDir "$LOCALAPPDATA\Programs\his-her-180"
RequestExecutionLevel user
ManifestDPIAware true
SetCompressor zlib

VIProductVersion 1.1.0.0
VIAddVersionKey ProductName "${APP}"
VIAddVersionKey CompanyName "${APP}"
VIAddVersionKey FileDescription "${APP}, the installer"
VIAddVersionKey FileVersion 1.1
VIAddVersionKey LegalCopyright ""

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_WELCOMEFINISHPAGE_BITMAP "${PICTURE}"
!define MUI_FINISHPAGE_TITLE "The app is on your PC"
!define MUI_FINISHPAGE_TEXT "Its icon is on the desktop and in the Start menu. Log in once, and it stays logged in."
!define MUI_FINISHPAGE_RUN "$INSTDIR\holy-glow-up.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open it now"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE English

Section
  SetOutPath $INSTDIR
  File holy-glow-up.exe
  Delete "$DESKTOP\${EARLIER}.lnk"
  Delete "$SMPROGRAMS\${EARLIER}.lnk"
  Delete $INSTDIR\his-her-180.exe
  WriteUninstaller $INSTDIR\remove.exe
  CreateShortCut "$DESKTOP\${APP}.lnk" $INSTDIR\holy-glow-up.exe
  CreateShortCut "$SMPROGRAMS\${APP}.lnk" $INSTDIR\holy-glow-up.exe
  WriteRegStr HKCU "${REMOVE}" DisplayName "${APP}"
  WriteRegStr HKCU "${REMOVE}" DisplayIcon $INSTDIR\holy-glow-up.exe
  WriteRegStr HKCU "${REMOVE}" DisplayVersion 1.1
  WriteRegStr HKCU "${REMOVE}" Publisher "${APP}"
  WriteRegStr HKCU "${REMOVE}" UninstallString '"$INSTDIR\remove.exe"'
  WriteRegStr HKCU "${REMOVE}" QuietUninstallString '"$INSTDIR\remove.exe" /S'
  WriteRegDWORD HKCU "${REMOVE}" NoModify 1
  WriteRegDWORD HKCU "${REMOVE}" NoRepair 1
SectionEnd

; Only what was put there goes. The days and notes are on the site, and stay.
Section Uninstall
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMPROGRAMS\${APP}.lnk"
  Delete $INSTDIR\holy-glow-up.exe
  Delete $INSTDIR\remove.exe
  RMDir $INSTDIR
  DeleteRegKey HKCU "${REMOVE}"
SectionEnd
