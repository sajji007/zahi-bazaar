; Version 0.5.0 and older carried a demo with folder names too long for Windows' normal delete, so their own uninstaller stops half way
; and the update with it. That folder goes first, with the long-name form of the path; after that the update is an ordinary one.
!macro zbDropOldDemo DIR
  ${if} "${DIR}" != ""
  ${andIf} ${FileExists} "${DIR}\resources\demo\*.*"
  ${andIf} ${FileExists} "${DIR}\Zahi Bazaar Admin.exe"
    nsExec::Exec 'cmd.exe /d /c rd /s /q "\\?\${DIR}\resources\demo"'
    Pop $R9
  ${endIf}
!macroend
!macro customInit
  ReadRegStr $R8 HKCU "${INSTALL_REGISTRY_KEY}" InstallLocation
  !insertmacro zbDropOldDemo "$R8"
!macroend
; an old uninstaller that still fails does not stop the new version: its files are written over the old ones
!macro customUnInstallCheck
  ClearErrors
!macroend
!macro customUnInstallCheckCurrentUser
  ClearErrors
!macroend
!macro customInstall
  !insertmacro zbDropOldDemo "$INSTDIR"
!macroend
