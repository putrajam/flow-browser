// Setelan mesin web berubah, lalu Flow dibuka lagi selagi mesin lama belum berhenti atau macet. Flow harus tetap terbuka.
const { execFileSync, spawn } = require('child_process'), EXE = require('path').join(__dirname, '../../target', process.env.RILIS ? 'release' : 'debug', 'Pufutara.exe'), mk = require('./alat'); let gagal = 0;
const ok = (n, v, x = '') => { if (!v) gagal++; console.log(v ? 'ok   ' : 'GAGAL', n, JSON.stringify(x)); };
const PORT = +process.env.PORT || 9861, A = mk('mesin' + Date.now() % 1e6, PORT, { welcomed: true, seenVersion: 'kini', saveDisk: false });
const ps = (script) => execFileSync('powershell', ['-NoProfile', '-Command', script], { encoding: 'utf8' }).trim();
const engine = () => ps(`Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | ? { $_.CommandLine -like '*--remote-debugging-port=${PORT} *' -and $_.CommandLine -notlike '*--type=*' } | % { "$($_.ProcessId) $($_.CommandLine -match 'disk-cache-size=1 ')" }`);
(async () => {
    A.start(); await A.siap(); await A.ui('pufu.settings.set({saveDisk:true})'); await A.sleep(300);
    const lama = A.pid(); await A.ui('void pufu.window.close()').catch(() => {}); await A.sleep(150);
    let t = A.start(); await A.siap().then(() => ok('dibuka lagi tepat setelah ditutup', true, Date.now() - t), (e) => ok('dibuka lagi tepat setelah ditutup', false, e.message));
    const satu = engine(); ok('memakai setelan baru', /True/i.test(satu), satu);

    // Mesin macet tanpa pemilik: utasnya dibekukan, lalu Flow dihentikan paksa.
    await A.ui('pufu.settings.set({saveDisk:false})'); await A.sleep(300); const pid = parseInt(satu, 10);
    ps(`Add-Type -Name N -Namespace U -MemberDefinition '[DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr h);'; [void][U.N]::NtSuspendProcess((Get-Process -Id ${pid}).Handle)`);
    process.kill(A.pid()); await A.sleep(1500); ok('mesin lama masih menggantung', engine().startsWith(String(pid)), pid);
    t = A.start(); await A.siap().then(() => ok('terbuka walau mesin lama macet', true, Date.now() - t), (e) => ok('terbuka walau mesin lama macet', false, e.message));
    const dua = engine(); ok('mesin lama diganti', dua && !dua.startsWith(String(pid)) && /False/i.test(dua), dua); void lama;

    // Mesin yang masih sehat dengan setelan lama: ditahan jendela Flow lain yang penandanya berbeda (alamat foldernya ditulis lain).
    const lain = spawn(EXE, [`--user-data-dir=${A.dir}\\.`, '--profile=default'], { stdio: 'ignore', env: { ...process.env, FLOW_LUAR: '1', WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: A.args } });
    await A.sleep(4000); const penahan = lain.exitCode; await A.ui('pufu.settings.set({saveDisk:true})'); await A.sleep(300); process.kill(A.pid()); await A.sleep(1500);
    ok('mesin lama ditahan', penahan === null && engine() === dua, [penahan, engine()]);
    t = A.start(); await A.siap().then(() => ok('terbuka walau mesin lama ditahan', true, Date.now() - t), (e) => ok('terbuka walau mesin lama ditahan', false, e.message));
    const tiga = engine(); ok('mesinnya diganti', /True/i.test(tiga), tiga); lain.kill();
    ps(`Get-CimInstance Win32_Process -Filter "Name='Pufutara.exe'" | ? { $_.CommandLine -like '*${require('path').basename(A.dir)}*' } | % { Stop-Process -Id $_.ProcessId -Force }`);
    console.log('gagal', gagal); process.exit(gagal);
})().catch((e) => { console.log(e); process.exit(1); });
