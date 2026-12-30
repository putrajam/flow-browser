const S=require('./server'),mk=require('./alat');let g=0;const ok=(n,v,x='')=>{if(!v)g++;console.log(v?'ok  ':'GAGAL',n,JSON.stringify(x))};
S.start(9843);const A=mk('memo'+Date.now()%1e6,9841,{welcomed:true,seenVersion: 'kini',keepAwake:['localhost'],sleepMinutes:0});
(async()=>{A.start();await A.siap();const u=p=>`http://127.0.0.1:9843/?${p}`;for(const a of [u('isi'),u('biasa'),'http://localhost:9843/?jaga',u('aktif')]){await A.ui(`createTab('${a}')`);await A.sleep(1300)}
await A.js('?isi',"void(document.getElementById('isi').value='belum dikirim')");
const made=()=>A.ui("allTabIds().map(id=>{const w=document.getElementById(id);return [w.pufuState.url.slice(-5),w.pufuState.made,tabElement(id).classList.contains('asleep')]})");
await A.ui('setSetting("memoryLimit",8000)');await A.ui('trimMemory(8000*1024)');ok('di bawah batas: tidak ada yang dilepas',(await made()).slice(1).every(x=>x[1]),await made());
await A.ui('trimMemory(1)');await A.sleep(300);const m=await made();ok('hanya tab biasa dilepas',m.find(x=>x[0]==='biasa')[1]===false&&m.find(x=>x[0]==='/?isi')[1]&&m.find(x=>x[0]==='?jaga'.slice(-5))[1]&&m.find(x=>x[0]==='aktif')[1],m);
await A.ui("switchTab(allTabIds()[2])");await A.sleep(2000);ok('dibuka lagi',(await made())[2][1]&&(await A.list()).some(t=>t.url.includes('?biasa')),await made());
await A.ui("switchTab(allTabIds()[1])");await A.sleep(500);ok('isian tetap ada',await A.js('?isi',"document.getElementById('isi').value")==='belum dikirim');
await A.stop();console.log('gagal',g);process.exit()})().catch(e=>{console.log(e);process.exit(1)});
