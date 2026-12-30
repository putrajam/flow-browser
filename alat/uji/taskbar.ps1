# Id aplikasi (penentu tombol taskbar terpisah) dan ikon besar jendela tiap proses.
param([string]$ProcId, [string]$Out)
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System; using System.Runtime.InteropServices;
[StructLayout(LayoutKind.Sequential)] public struct Kunci { public Guid f; public uint p; }
[StructLayout(LayoutKind.Sequential)] public struct Isi { public ushort vt, a, b, c; public IntPtr s, t; }
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IStore { void GetCount(out uint n); void GetAt(uint i, out Kunci k); void GetValue(ref Kunci k, out Isi v); void SetValue(ref Kunci k, ref Isi v); void Commit(); }
public class Ikon {
  [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
  [DllImport("shell32.dll", PreserveSig = false)] static extern void SHGetPropertyStoreForWindow(IntPtr h, ref Guid g, out IStore s);
  public static string Baca(IntPtr h, uint pid) {
    IStore s; Guid g = typeof(IStore).GUID; SHGetPropertyStoreForWindow(h, ref g, out s);
    Kunci k; k.f = new Guid("9F4C2855-9F79-4B39-A8D0-E1D42DE1D5F3"); k.p = pid; Isi v; s.GetValue(ref k, out v);
    return v.vt == 31 ? Marshal.PtrToStringUni(v.s) : v.vt == 0 ? "-" : "jenis " + v.vt;
  }
}
'@
foreach ($id in $ProcId -split ',') {
  $window = (Get-Process -Id $id).MainWindowHandle
  "ID $id $([Ikon]::Baca($window, 5)) | $([Ikon]::Baca($window, 2)) | $([Ikon]::Baca($window, 3)) | $([Ikon]::Baca($window, 4))"
  $icon = [Ikon]::SendMessage($window, 0x7F, [IntPtr]1, [IntPtr]0)
  if ($icon -ne [IntPtr]::Zero) { $b = [Drawing.Icon]::FromHandle($icon).ToBitmap(); $b.Save("$Out-$id.png"); "IKON $id $($b.Width)" }
}
