param([int]$ProcId,[string]$Out)
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System;using System.Runtime.InteropServices;
public class Q{[DllImport("user32.dll")]public static extern bool SetProcessDPIAware(); delegate bool P(IntPtr h,IntPtr l);public struct R{public int l,t,r,b;}[DllImport("user32.dll")]static extern bool EnumWindows(P p,IntPtr l);[DllImport("user32.dll")]static extern uint GetWindowThreadProcessId(IntPtr h,out uint p);[DllImport("user32.dll")]static extern bool IsWindowVisible(IntPtr h);[DllImport("user32.dll")]public static extern bool GetWindowRect(IntPtr h,out R r);[DllImport("user32.dll")]public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint f);
public static IntPtr F(uint pid){IntPtr f=IntPtr.Zero;EnumWindows((h,l)=>{uint p;R r;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)&&GetWindowRect(h,out r)&&r.r-r.l>300&&r.b-r.t>200){f=h;return false;}return true;},IntPtr.Zero);return f;}}
"@
[void][Q]::SetProcessDPIAware();$h=[Q]::F($ProcId);$r=New-Object Q+R;[void][Q]::GetWindowRect($h,[ref]$r)
$b=New-Object Drawing.Bitmap ($r.r-$r.l),($r.b-$r.t);$g=[Drawing.Graphics]::FromImage($b);$dc=$g.GetHdc();[void][Q]::PrintWindow($h,$dc,2);$g.ReleaseHdc($dc);$b.Save($Out);"$($b.Width)x$($b.Height)"
