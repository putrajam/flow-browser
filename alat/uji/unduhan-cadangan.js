const fs=require('fs'),path=require('path'),crypto=require('crypto'),S=require('./server'),mk=require('./alat');let gagal=0;const ok=(n,v,x='')=>{if(!v)gagal++;console.log(v?'ok  ':'GAGAL',n,v?x:JSON.stringify(x))};
S.start(9812);const D=require('path').join(__dirname,'../../target/uji','unduh12');fs.rmSync(D,{recursive:true,force:true});fs.mkdirSync(D,{recursive:true});
const A=mk('cepatb'+Date.now()%1e6,9802,{welcomed:true,seenVersion: 'kini',downloadDirectory:D,downloadLanes:8});
(async()=>{A.start();await A.siap();await A.ui("pufu.site.permit('http://127.0.0.1:9812|multiple-downloads','allow')");await A.ui("createTab('http://127.0.0.1:9812/')");await A.muat('127.0.0.1:9812');
const klik=n=>A.js('127.0.0.1:9812',`void document.getElementById('${n}').click()`),daftar=()=>A.ui('App.downloadCache');
const tunggu=async(n,s)=>{const t=Date.now();let e;while(Date.now()-t<s*1000){e=(await daftar()).find(e=>e.name.startsWith(n));if(e&&e.state!=='progressing')break;await A.sleep(200)}return{e,s:(Date.now()-t)/1000}};
const cocok=f=>fs.existsSync(path.join(D,f))&&crypto.createHash('sha256').update(fs.readFileSync(path.join(D,f))).digest('hex')===S.hash;
let r;await Promise.all(['ganti','tanpa'].map(klik));for(const n of ['ganti','tanpa']){r=await tunggu(n,30);ok(n+': kembali ke cara biasa',r.e?.state==='completed'&&cocok(n+'.bin')&&!r.e.lanes,{e:r.e,st:S.stat[n]})}
await klik('biasa');await A.sleep(700);let id=(await daftar())[0];await A.ui(`pufu.downloads.action('${id.id}','pause')`);await A.sleep(500);const a=(await daftar())[0];await A.sleep(700);const b=(await daftar())[0];ok('jeda benar-benar berhenti',a.paused&&a.received===b.received&&a.lanes===0,[a,b]);
await A.ui(`pufu.downloads.action('${id.id}','resume')`);r=await tunggu('biasa',25);ok('lanjut sampai utuh',r.e?.state==='completed'&&cocok('biasa.bin'),r.e);
await klik('alih');await A.sleep(900);id=(await daftar())[0];await A.ui(`pufu.downloads.action('${id.id}','cancel')`);await A.sleep(1500);ok('batal',(await daftar())[0].state==='cancelled',id);
ok('tidak ada sisa berkas sementara',!fs.readdirSync(D).some(f=>/pufutara$|crdownload/.test(f)),fs.readdirSync(D));
await A.stop();console.log('gagal',gagal);process.exit()})().catch(e=>{console.log(e);process.exit(1)});
