# Klik sungguhan pada ikon extension: buka, klik lagi untuk menutup, buka, lalu klik halaman untuk menutup. Hanya mengeklik jendela milik proses uji.
param([int]$ProcId, [int]$X, [int]$Y, [string]$Foto)
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class K { public delegate bool P(IntPtr h, IntPtr l); public struct R { public int L, T, X, B; } public struct Q { public int X, Y; }
[DllImport("user32.dll")] static extern bool EnumWindows(P p, IntPtr l);
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out R r);
[DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref Q q);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern bool GetCursorPos(out Q q);
[DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Q q);
[DllImport("user32.dll")] static extern void mouse_event(int f, int x, int y, int d, IntPtr e);
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
public static bool Buka(uint pid) { bool ada = false; EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h)) { var s = new StringBuilder(99); GetWindowText(h, s, 99); if (s.ToString() == "Polos") ada = true; } return true; }, IntPtr.Zero); return ada; }
public static bool Klik(uint pid, int x, int y) { Q q; q.X = x; q.Y = y; Q lama; GetCursorPos(out lama); uint p; GetWindowThreadProcessId(WindowFromPoint(q), out p); if (p != pid) { var n = System.Diagnostics.Process.GetProcessById((int)p).ProcessName; if (n != "msedgewebview2") return false; }
  SetCursorPos(x, y); mouse_event(2, 0, 0, 0, IntPtr.Zero); mouse_event(4, 0, 0, 0, IntPtr.Zero); System.Threading.Thread.Sleep(60); SetCursorPos(lama.X, lama.Y); return true; } }
'@
[K]::SetProcessDPIAware() | Out-Null
$h = (Get-Process -Id $ProcId).MainWindowHandle; $depan = 0
[K]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 300
[K]::GetWindowThreadProcessId([K]::GetForegroundWindow(), [ref]$depan) | Out-Null
if ($depan -ne $ProcId) { 'bukan-depan'; exit }
$o = New-Object K+Q; [K]::ClientToScreen($h, [ref]$o) | Out-Null; $hasil = @()
foreach ($t in @(@($X, $Y), @($X, $Y), @($X, $Y), @(200, 500))) {
    if (-not [K]::Klik($ProcId, $o.X + $t[0], $o.Y + $t[1])) { 'tertutup-jendela-lain'; exit }
    Start-Sleep -Milliseconds 1800; $hasil += [K]::Buka($ProcId)
    if ($Foto -and $hasil.Count -eq 1) { Add-Type -AssemblyName System.Drawing; $r = New-Object K+R; [K]::GetWindowRect($h, [ref]$r) | Out-Null; $b = New-Object Drawing.Bitmap ($r.X - $r.L), 420; [Drawing.Graphics]::FromImage($b).CopyFromScreen($r.L, $r.T, 0, 0, $b.Size); $b.Save($Foto) }
}
$hasil -join ','
