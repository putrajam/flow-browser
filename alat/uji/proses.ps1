# RAM (working set privat) per proses, Flow rilis lawan Madify, satu halaman Wikipedia, profil dari banding.ps1. Jalankan sendirian.
# -Diam detik menunggu sebelum diukur; -Argumen mencetak argumen mesin web.
param([string]$Exe="$PSScriptRoot\..\..\target\release\Pufutara.exe",[int]$Kali=1,[int]$Diam=12,[switch]$Argumen,[switch]$HanyaFlow)
$sc=[IO.Path]::GetFullPath("$PSScriptRoot\..\..\target\uji\banding"); $asli=$env:LOCALAPPDATA; $hal='https://id.wikipedia.org/wiki/Indonesia'; $Exe=[IO.Path]::GetFullPath($Exe)
function Ukur($nama,$p){
  $a=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine; $i=@($p.Id)
  do{ $n=@($a|?{ $i -contains $_.ParentProcessId -and $i -notcontains $_.ProcessId }); $i+=$n.ProcessId }while($n.Count)
  $w=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess,WorkingSetPrivate|%{ $w[[int]$_.IDProcess]=$_.WorkingSetPrivate/1MB }
  $r=$a|?{ $i -contains $_.ProcessId }|%{ $k=if($_.CommandLine -match 'utility-sub-type=(\w+)'){$matches[1]}elseif($_.CommandLine -match '--type=([\w-]+)'){$matches[1]}elseif($_.Name -like 'msedge*'){'browser'}else{'aplikasi'}; [pscustomobject]@{k=$k;m=$w[[int]$_.ProcessId];c=$_.CommandLine} }
  "$nama $([math]::Round(($r|measure m -Sum).Sum)) MB  " + (($r|sort k|%{ "$($_.k):$([math]::Round($_.m,1))" }) -join ' ')
  if($Argumen){ $r|?{ $_.k -in 'browser','renderer' }|%{ '   '+$_.k+' '+($_.c -replace '"[^"]*msedgewebview2.exe"','') } }
  $r=$null; $i|?{ $_ }|%{ Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue }; Start-Sleep 2
}
foreach($k in 1..$Kali){
  if(!$HanyaFlow){ $env:LOCALAPPDATA="$sc\madify"; Remove-Item "$sc\madify\Madify\sesi.json" -ErrorAction SilentlyContinue; $p=Start-Process "$asli\Programs\Madify\Madify.exe" $hal -PassThru; $env:LOCALAPPDATA=$asli; Start-Sleep $Diam; Ukur 'Madify' $p }
  [IO.File]::WriteAllText("$sc\flow\Default\session.json","{`"savedAt`":1,`"tabs`":[{`"url`":`"$hal`",`"title`":`"Indonesia`",`"pinned`":false,`"active`":true}]}")
  $p=Start-Process $Exe "`"--user-data-dir=$sc\flow`" --profile=default" -PassThru; Start-Sleep $Diam; Ukur 'Flow  ' $p
}
