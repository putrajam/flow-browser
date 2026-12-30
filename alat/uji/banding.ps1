# Adu dengan Madify: halaman Wikipedia yang sama, bergantian, profil sementara di target\uji\banding. Jalankan sendirian saat komputer diam.
# Saringan = folder berisi easylist.txt dan easyprivacy.txt, supaya daftar iklan ikut terukur.
param([string]$Exe="$PSScriptRoot\..\..\target\release\Pufutara.exe",[int]$Kali=2,[string]$Saringan='')
$sc=[IO.Path]::GetFullPath("$PSScriptRoot\..\..\target\uji\banding"); $asli=$env:LOCALAPPDATA; $hal='https://id.wikipedia.org/wiki/Indonesia'; $Exe=[IO.Path]::GetFullPath($Exe)
$versi=[regex]::Match([IO.File]::ReadAllText("$PSScriptRoot\..\..\Cargo.toml"),'version = "(.+?)"').Groups[1].Value
[void](New-Item -ItemType Directory -Force "$sc\madify\Madify","$sc\flow\Default","$sc\flow\Saringan")
if($Saringan){ Copy-Item "$Saringan\*.txt" "$sc\flow\Saringan"; Get-ChildItem "$sc\flow\Saringan"|%{ $_.LastWriteTime=Get-Date } }
foreach($i in 1..$Kali){
[IO.File]::WriteAllText("$sc\madify\Madify\pengaturan.json",'{"welcomed":true}'); Remove-Item "$sc\madify\Madify\sesi.json" -ErrorAction SilentlyContinue
[IO.File]::WriteAllText("$sc\flow\Default\settings.json","{`"welcomed`":true,`"seenVersion`":`"$versi`",`"restoreMode`":`"otomatis`",`"autoUpdate`":false,`"askDefault`":false,`"language`":`"id`"}")
[IO.File]::WriteAllText("$sc\flow\Default\session.json","{`"savedAt`":1,`"tabs`":[{`"url`":`"$hal`",`"title`":`"Indonesia`",`"pinned`":false,`"active`":true}]}")
$env:LOCALAPPDATA="$sc\madify"; & "$PSScriptRoot\ukur.ps1" "$asli\Programs\Madify\Madify.exe" $hal 6 "Madify $i"; $env:LOCALAPPDATA=$asli; Start-Sleep 2
& "$PSScriptRoot\ukur.ps1" $Exe "`"--user-data-dir=$sc\flow`" --profile=default" 6 "Flow $i"; Start-Sleep 2 }
