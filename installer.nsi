; Installer Flow Browser (dulu Pufutara Browser). Sekali klik: pasang, lalu buka. Pembaruan berikutnya tidak lewat sini (lihat src/update.rs).
; Dibuat lewat siapkan-rilis.mjs. -DUJI membuat varian yang tidak menyentuh pemasangan asli.
Unicode true
SetCompressor /SOLID lzma
!ifdef UJI
  !define NAMA "Flow Uji"
  !define FOLDER "Pufutara Uji"
!else
  !define NAMA "Flow Browser"
  ; Folder dan kunci pemasangan memakai nama lama, supaya pemasangan yang sudah ada diperbarui, bukan digandakan.
  !define FOLDER "Pufutara Browser"
!endif
!define KUNCI "Software\Microsoft\Windows\CurrentVersion\Uninstall\${FOLDER}"
Name "${NAMA}"
OutFile "${KELUAR}"
Icon "ui\assets\icon.ico"
UninstallIcon "ui\assets\icon.ico"
RequestExecutionLevel user
InstallDir "$LOCALAPPDATA\Programs\${FOLDER}"
AutoCloseWindow true
ShowInstDetails nevershow
ShowUninstDetails nevershow
BrandingText "Pufutara"
Page instfiles
UninstPage uninstConfirm
UninstPage instfiles

!ifndef UJI
; Versi 2.x (Electron) dilepas dengan uninstaller-nya sendiri. Datanya di %APPDATA% tidak dihapus dan disalin saat pertama dibuka.
Function LepasVersiLama
  StrCpy $0 0
  ulang:
    EnumRegKey $1 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall" $0
    StrCmp $1 "" selesai
    IntOp $0 $0 + 1
    StrCmp $1 "${FOLDER}" ulang
    ReadRegStr $2 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\$1" "DisplayName"
    StrCpy $3 $2 17
    StrCmp $3 "Pufutara Browser " 0 ulang
    ReadRegStr $4 HKCU "Software\$1" "InstallLocation"
    StrCmp $4 "" ulang
    IfFileExists "$4\Uninstall Pufutara Browser.exe" 0 ulang
    ExecWait '"$4\Uninstall Pufutara Browser.exe" /S /currentuser _?=$4'
    Delete "$4\Uninstall Pufutara Browser.exe"
    RMDir "$4"
    StrCpy $0 0
  selesai:
FunctionEnd
!endif

Section
!ifndef UJI
  Call LepasVersiLama
!endif
  SetOutPath "$INSTDIR"
  ; Exe yang sedang jalan tidak bisa ditimpa, tapi bisa diganti namanya.
  Delete "$INSTDIR\Pufutara.lama"
  Rename "$INSTDIR\Pufutara.exe" "$INSTDIR\Pufutara.lama"
  File "target\release\Pufutara.exe"
  WriteUninstaller "$INSTDIR\Hapus Pufutara.exe"
!ifndef UJI
  Delete "$SMPROGRAMS\Pufutara Browser.lnk"
  Delete "$DESKTOP\Pufutara Browser.lnk"
!endif
  CreateShortcut "$SMPROGRAMS\${NAMA}.lnk" "$INSTDIR\Pufutara.exe"
  CreateShortcut "$DESKTOP\${NAMA}.lnk" "$INSTDIR\Pufutara.exe"
  WriteRegStr HKCU "${KUNCI}" "DisplayName" "${NAMA}"
  WriteRegStr HKCU "${KUNCI}" "DisplayVersion" "${VERSI}"
  WriteRegStr HKCU "${KUNCI}" "Publisher" "PUFUTARA"
  WriteRegStr HKCU "${KUNCI}" "DisplayIcon" "$INSTDIR\Pufutara.exe"
  WriteRegStr HKCU "${KUNCI}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KUNCI}" "UninstallString" '"$INSTDIR\Hapus Pufutara.exe"'
  WriteRegDWORD HKCU "${KUNCI}" "NoModify" 1
  WriteRegDWORD HKCU "${KUNCI}" "NoRepair" 1

!ifndef UJI
  ; Muncul di daftar browser pada Setelan Windows. Pilihan browser utamanya tetap di tangan pengguna.
  ExecWait '"$INSTDIR\Pufutara.exe" --daftar'
!endif

  SetRegView 32
  ReadRegStr $0 HKLM "SOFTWARE\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 ada
  ReadRegStr $0 HKCU "Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}" "pv"
  StrCmp $0 "" 0 ada
    MessageBox MB_OK|MB_ICONINFORMATION "Windows ini belum punya WebView2, mesin web dari Microsoft yang dipakai Flow. Halaman unduhannya akan dibuka. Pasang dulu, lalu buka Flow." /SD IDOK
    ExecShell "open" "https://go.microsoft.com/fwlink/p/?LinkId=2124703"
    Goto akhir
  ada:
!ifndef UJI
  Exec '"$INSTDIR\Pufutara.exe"'
!endif
  akhir:
SectionEnd

Section Uninstall
  ; Profil, bookmark, dan sandi di %LOCALAPPDATA%\Pufutara Browser sengaja ditinggal.
  Delete "$INSTDIR\Pufutara.exe"
  Delete "$INSTDIR\Pufutara.lama"
  Delete "$INSTDIR\Hapus Pufutara.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\${NAMA}.lnk"
  Delete "$DESKTOP\${NAMA}.lnk"
  DeleteRegKey HKCU "${KUNCI}"
!ifndef UJI
  DeleteRegKey HKCU "Software\Classes\FlowBrowserHTML"
  DeleteRegKey HKCU "Software\Clients\StartMenuInternet\Flow Browser"
  DeleteRegValue HKCU "Software\RegisteredApplications" "Flow Browser"
!endif
SectionEnd
