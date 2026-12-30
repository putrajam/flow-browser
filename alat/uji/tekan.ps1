# Menekan tombol sungguhan. Berhenti kalau jendela paling depan bukan milik proses uji, supaya tidak mengetik di aplikasi lain.
# Satu proses untuk satu uji: tombol dibaca baris demi baris dari stdin, karena memulai PowerShell tiap tombol lambat.
param([int]$ProcId)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace U -Name W -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);'
$jendela = (Get-Process -Id $ProcId).MainWindowHandle
while ($null -ne ($tombol = [Console]::In.ReadLine())) {
    $depan = 0; [U.W]::GetWindowThreadProcessId([U.W]::GetForegroundWindow(), [ref]$depan) | Out-Null
    if ($depan -ne $ProcId) { [U.W]::SetForegroundWindow($jendela) | Out-Null; Start-Sleep -Milliseconds 300; [U.W]::GetWindowThreadProcessId([U.W]::GetForegroundWindow(), [ref]$depan) | Out-Null }
    if ($depan -ne $ProcId) { [Console]::Out.WriteLine('bukan-depan'); continue }
    [System.Windows.Forms.SendKeys]::SendWait($tombol); [Console]::Out.WriteLine('ok')
}
