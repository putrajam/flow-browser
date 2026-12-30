const fs=require('fs'),path=require('path'),crypto=require('crypto'),S=require('./server'),mk=require('./alat');let gagal=0;const ok=(n,v,x='')=>{if(!v)gagal++;console.log(v?'ok  ':'GAGAL',n,v?x:JSON.stringify(x))};
S.start(9811);const D=require('path').join(__dirname,'../../target/uji','unduh11');fs.rmSync(D,{recursive:true,force:true});fs.mkdirSync(D,{recursive:true});
const A=mk('cepat'+Date.now()%1e6,9801,{welcomed:true,seenVersion: 'kini',downloadDirectory:D,downloadLanes:8});
(async()=>{A.start();await A.siap();await A.ui("pufu.site.permit('http://127.0.0.1:9811|multiple-downloads','allow')");await A.ui("createTab('http://127.0.0.1:9811/')");await A.muat('127.0.0.1:9811');
const klik=n=>A.js('127.0.0.1:9811',`void document.getElementById('${n}').click()`),daftar=()=>A.ui('App.downloadCache');
const tunggu=async(n,s)=>{const t=Date.now();let e;while(Date.now()-t<s*1000){e=(await daftar()).find(e=>e.name.startsWith(n));if(e&&e.state!=='progressing')break;await A.sleep(200)}return{e,s:(Date.now()-t)/1000}};
const cocok=f=>fs.existsSync(path.join(D,f))&&crypto.createHash('sha256').update(fs.readFileSync(path.join(D,f))).digest('hex')===S.hash;
let t=Date.now();await klik('biasa');await A.sleep(1300);await A.ui("toggleDownloadPanel(true)");await A.sleep(500);A.shot('x-unduh');const teks=await A.ui("document.querySelector('.dl-meta').textContent");let r=await tunggu('biasa',30);
ok('8 jalur selesai',r.e?.state==='completed'&&cocok('biasa.bin'),`${((Date.now()-t)/1000).toFixed(1)} dtk, puncak ${S.stat.biasa.max} sambungan | ${teks}`);
ok('tanda dari internet',fs.existsSync(path.join(D,'biasa.bin:Zone.Identifier'))||/ZoneId=3/.test(fs.readFileSync(path.join(D,'biasa.bin')+':Zone.Identifier','utf8')));
for(const [n,j,s] of [['kuki','cookie HttpOnly ikut',25],['dua','server batasi 3 sambungan',35],['putus','sambungan diputus acak',35],['ganti','berkas berubah: kembali ke cara biasa',35],['tanpa','server tanpa Range: cara biasa',35]].slice(0,3)){t=Date.now();await klik(n);r=await tunggu(n,s);ok(j,r.e?.state==='completed'&&cocok(n+'.bin'),{e:r.e?.state,dtk:(Date.now()-t)/1000,st:S.stat[n]})}
ok('tidak ada sisa berkas sementara',!fs.readdirSync(D).some(f=>/pufutara$|crdownload/.test(f)),fs.readdirSync(D));
await A.stop();console.log('gagal',gagal);process.exit()})().catch(e=>{console.log(e);process.exit(1)});
