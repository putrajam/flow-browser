param([string]$Exe,[string]$Arg='',[int]$Detik=14,[string]$Nama='x')
$ErrorActionPreference='SilentlyContinue'
function Tree($root){ $all=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine,WorkingSetSize,PrivatePageCount,KernelModeTime,UserModeTime; $ids=@($root); $out=@($all|?{$_.ProcessId -eq $root}); do{ $n=@($all|?{$ids -contains $_.ParentProcessId -and $ids -notcontains $_.ProcessId}); $out+=$n; $ids+=$n.ProcessId }while($n.Count); $out }
function Cpu($t){ (($t|%{$_.KernelModeTime+$_.UserModeTime}|Measure-Object -Sum).Sum)/1e7 }
Add-Type @"
using System;using System.Runtime.InteropServices;
public class V{ delegate bool P(IntPtr h,IntPtr l);public struct R{public int l,t,r,b;}[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern bool SetWindowPos(IntPtr h,IntPtr a,int x,int y,int w,int t,uint f);[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int n);[DllImport("user32.dll")]public static extern bool PostMessage(IntPtr h,uint m,IntPtr w,IntPtr l);
public static IntPtr F(uint pid){IntPtr f=IntPtr.Zero;EnumWindows((h,l)=>{uint p;R r;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)&&GetWindowRect(h,out r)&&r.r-r.l>300&&r.b-r.t>200){f=h;return false;}return true;},IntPtr.Zero);return f;}}
"@
$sw=[Diagnostics.Stopwatch]::StartNew()
if($Arg){$p=Start-Process $Exe -ArgumentList $Arg -PassThru}else{$p=Start-Process $Exe -PassThru}
while($sw.ElapsedMilliseconds -lt 12000){ if([V]::F($p.Id) -ne [IntPtr]::Zero){break}; Start-Sleep -Milliseconds 15 }
$jendela=$sw.ElapsedMilliseconds
Start-Sleep -Milliseconds 1500; $h=[V]::F($p.Id); [void][V]::SetWindowPos($h,[IntPtr]-1,60,20,1500,950,0x50); Start-Sleep -Seconds $Detik
$t=Tree $p.Id; $c1=Cpu $t; Start-Sleep 4; $t=Tree $p.Id; $c2=Cpu $t
$perf=Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess,WorkingSetPrivate
$pws=@{}; $perf|%{$pws[[int]$_.IDProcess]=$_.WorkingSetPrivate}
$jenis=$t|%{ $k=if($_.CommandLine -match '--type=([\w-]+)'){$matches[1]}elseif($_.Name -like 'msedge*'){'browser'}else{'aplikasi'}; if($_.CommandLine -match 'utility-sub-type=([\w.]+)'){$k+=':'+($matches[1] -split '\.')[0]}; "$k=$([int]($pws[[int]$_.ProcessId]/1MB))" }
"{0}: jendela {1} ms | proses {2} | RAM {3} MB | commit {4} MB | CPU mulai {5:n1} dtk | CPU diam {6:n1}%" -f $Nama,$jendela,$t.Count,[int](($t|%{$pws[[int]$_.ProcessId]}|Measure-Object -Sum).Sum/1MB),[int](($t.PrivatePageCount|Measure-Object -Sum).Sum/1MB),$c1,(($c2-$c1)/4*100)
"   "+($jenis -join ' ')
$h=[V]::F($p.Id); [void][V]::ShowWindow($h,6); Start-Sleep 4; $t=Tree $p.Id; $pws=@{}; Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess,WorkingSetPrivate|%{$pws[[int]$_.IDProcess]=$_.WorkingSetPrivate}; "   diminimalkan: RAM "+[int](($t|%{$pws[[int]$_.ProcessId]}|Measure-Object -Sum).Sum/1MB)+" MB"; [void][V]::ShowWindow($h,9); $udf=($t|?{$_.Name -like 'msedge*'}|Select-Object -First 1).CommandLine; if($udf -match 'user-data-dir="?([^"]+?)"?( --|$)'){ "   data: "+$matches[1] }
[void][V]::PostMessage([V]::F($p.Id),0x10,[IntPtr]::Zero,[IntPtr]::Zero); Start-Sleep 3; if(!$p.HasExited){ Stop-Process -Id $p.Id -Force; "   (dihentikan paksa)" }


