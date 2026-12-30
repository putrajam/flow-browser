# Kirim Ctrl+gulir Windows ke halaman web milik satu proses uji, tanpa menyentuh kursor atau fokus pemilik.
param([int]$ProcId, [int]$Delta = 120)
Add-Type @'
using System; using System.Text; using System.Runtime.InteropServices;
public class Roda { public delegate bool P(IntPtr h, IntPtr l); public struct R { public int L, T, X, B; }
[DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr w, P p, IntPtr l);
[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r);
[DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);
public static string Go(IntPtr top, int delta) { IntPtr page = IntPtr.Zero; R at = new R(); long least = long.MaxValue;
  EnumChildWindows(top, (h, l) => { var c = new StringBuilder(99); GetClassName(h, c, 99); R r; GetWindowRect(h, out r); long area = (long)(r.X - r.L) * (r.B - r.T);
    if (c.ToString() == "Chrome_RenderWidgetHostHWND" && IsWindowVisible(h) && area > 10000 && area < least) { least = area; page = h; at = r; } return true; }, IntPtr.Zero);
  if (page == IntPtr.Zero) return "tanpa halaman";
  PostMessage(page, 0x20A, (IntPtr)((delta << 16) | 8), (IntPtr)((((at.T + 200) & 0xFFFF) << 16) | ((at.L + 200) & 0xFFFF))); return "dikirim " + (at.X - at.L) + "x" + (at.B - at.T); } }
'@
[Roda]::Go((Get-Process -Id $ProcId).MainWindowHandle, $Delta)
