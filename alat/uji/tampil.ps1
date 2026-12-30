# Lama dari klik sampai HALAMAN terlihat (bukan cuma jendelanya), lawan Madify. Halaman uji berwarna magenta; titik tengah layar dibaca berulang.
# Jalankan sendirian saat komputer diam, sesudah banding.ps1 pernah jalan (profilnya dipakai lagi).
param([string]$Exe="$PSScriptRoot\..\..\target\release\Pufutara.exe",[int]$Kali=3)
$sc=[IO.Path]::GetFullPath("$PSScriptRoot\..\..\target\uji\banding"); $asli=$env:LOCALAPPDATA; $Exe=[IO.Path]::GetFullPath($Exe); $hal='http://127.0.0.1:9886/'
Add-Type @"
using System;using System.Runtime.InteropServices;
public class L{public delegate bool P(IntPtr h,IntPtr l);public struct R{public int l,t,r,b;}[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);[DllImport("user32.dll")]static extern IntPtr GetDC(IntPtr h);[DllImport("gdi32.dll")]static extern uint GetPixel(IntPtr d,int x,int y);[DllImport("user32.dll")]public static extern bool SetProcessDPIAware();[DllImport("user32.dll")]static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int t,uint f);
static IntPtr dc=GetDC(IntPtr.Zero);
public static IntPtr F(uint pid){IntPtr f=IntPtr.Zero;EnumWindows((h,l)=>{uint p;R r;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)&&GetWindowRect(h,out r)&&r.r-r.l>300&&r.b-r.t>200){f=h;return false;}return true;},IntPtr.Zero);return f;}
public static void Atas(IntPtr h){SetWindowPos(h,(IntPtr)(-1),0,0,0,0,0x13);}
public static bool M(IntPtr h){R r;GetWindowRect(h,out r);return GetPixel(dc,(r.l+r.r)/2,(r.t+r.b)/2)==0xFF00FF;}}
"@
[void][L]::SetProcessDPIAware()
function Ukur($nama,$prog,$arg){ $sw=[Diagnostics.Stopwatch]::StartNew(); $p=Start-Process $prog -ArgumentList $arg -PassThru; $j=0
while($sw.ElapsedMilliseconds -lt 15000){ $h=[L]::F($p.Id); if($h -ne [IntPtr]::Zero){ if(!$j){$j=$sw.ElapsedMilliseconds;[L]::Atas($h)}; if([L]::M($h)){break} }; Start-Sleep -Milliseconds 10 }
"{0,-8} jendela {1,5} ms | halaman terlihat {2,5} ms" -f $nama,$j,$sw.ElapsedMilliseconds; [void][L]::PostMessage([L]::F($p.Id),0x10,[IntPtr]::Zero,[IntPtr]::Zero); Start-Sleep 3; if(!$p.HasExited){Stop-Process -Id $p.Id -Force}; Start-Sleep 1 }
foreach($i in 1..$Kali){ [IO.File]::WriteAllText("$sc\madify\Madify\pengaturan.json",'{"welcomed":true}'); Remove-Item "$sc\madify\Madify\sesi.json" -ea 0
[IO.File]::WriteAllText("$sc\flow\Default\session.json","{`"savedAt`":1,`"tabs`":[{`"url`":`"$hal`",`"title`":`"Uji`",`"pinned`":false,`"active`":true}]}")
$env:LOCALAPPDATA="$sc\madify"; Ukur 'Madify' "$asli\Programs\Madify\Madify.exe" $hal; $env:LOCALAPPDATA=$asli; Ukur 'Flow' $Exe "`"--user-data-dir=$sc\flow`" --profile=default --buka $hal" }
