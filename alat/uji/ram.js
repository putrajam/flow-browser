// RAM (working set privat) dengan satu halaman terbuka, per jenis proses, untuk membandingkan argumen mesin web. Jendela di luar layar (exe debug).
// PULSA=1 mengukur lagi sesudah mesinnya diminta merapikan memori (sampah JavaScript dan cache dibuang).
// Pakai: node ram.js "nama=argumen" "nama2=argumen" ...  HAL=<alamat> untuk halaman lain, SET='{"kunci":nilai}' untuk setelan, EXE=<exe>.
// Angka per proses: RAM/dipesan (commit).
const mk = require('./alat'), { execFileSync } = require('child_process');
const PS = (pid) => `$a=Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,Name,CommandLine;$i=@(${pid});do{$n=@($a|?{$i -contains $_.ParentProcessId -and $i -notcontains $_.ProcessId});$i+=$n.ProcessId}while($n.Count);$w=@{};$c=@{};Get-CimInstance Win32_PerfRawData_PerfProc_Process -Property IDProcess,WorkingSetPrivate,PrivateBytes|%{$w[[int]$_.IDProcess]=$_.WorkingSetPrivate;$c[[int]$_.IDProcess]=$_.PrivateBytes};$a|?{$i -contains $_.ProcessId}|%{$k=if($_.CommandLine -match 'utility-sub-type=([\\w]+)'){$matches[1]}elseif($_.CommandLine -match '--type=([\\w-]+)'){$matches[1]}elseif($_.Name -like 'msedge*'){'browser'}else{'flow'};"$k $([math]::Round($w[[int]$_.ProcessId]/1MB,1)) $([math]::Round($c[[int]$_.ProcessId]/1MB,1))"}`;
(async () => {
    for (const [n, isi] of process.argv.slice(2).map((x) => [x.split('=')[0], x.slice(x.indexOf('=') + 1)]).entries()) {
        const [nama, arg] = isi, port = 9700 + n * 2, A = mk('ram' + n + Date.now() % 1e6, port, { welcomed: true, seenVersion: 'kini', askDefault: false, language: 'id', ...JSON.parse(process.env.SET || '{}') });
        A.start({ ARGUMEN: arg }, process.env.EXE); await A.siap(); await A.ui(`navigateActive(${JSON.stringify(process.env.HAL || 'https://id.wikipedia.org/wiki/Indonesia')})`); await A.sleep(14000);
        const ukur = (label) => { const daftar = execFileSync('powershell', ['-NoProfile', '-Command', PS(A.pid())], { encoding: 'utf8' }).trim().split(/\r?\n/).map((b) => b.split(' ')).map(([k, v, c]) => [k, Number(v.replace(',', '.')), Number(c.replace(',', '.'))]);
            console.log(label.padEnd(16), Math.round(daftar.reduce((a, [, v]) => a + v, 0)) + ' MB', 'dipesan ' + Math.round(daftar.reduce((a, [, , c]) => a + c, 0)), daftar.map(([k, v, c]) => k + ':' + v + '/' + c).join(' ')); };
        ukur(nama);
        if (process.env.PULSA) for (const m of ['index.html', 'wikipedia']) { await A.on(m, 'Memory.simulatePressureNotification', { level: 'critical' }); await A.on(m, 'HeapProfiler.collectGarbage'); await A.sleep(5000); ukur('+ rapikan ' + m); }
        await A.stop();
    }
    process.exit();
})();
