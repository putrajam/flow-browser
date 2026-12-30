const http=require('http'),crypto=require('crypto');
const SIZE=40*1024*1024,data=Buffer.alloc(SIZE);let x=7;for(let i=0;i<SIZE;i+=4){x=(x*1103515245+12345)>>>0;data.writeUInt32LE(x,i)}
exports.hash=crypto.createHash('sha256').update(data).digest('hex');exports.SIZE=SIZE;
exports.stat={};const live={};
exports.start=(port,rate=4e6)=>http.createServer((q,r)=>{const u=new URL(q.url,'http://x'),k=u.pathname.split('/')[1];
 if(k===''){r.setHeader('Set-Cookie','masuk=ya; HttpOnly');r.setHeader('content-type','text/html');return r.end(['biasa','tanpa','kuki','dua','putus','ganti','alih'].map(n=>`<a id=${n} href="/${n}/${n}.bin" download>${n}</a><br>`).join('')+'<input id=isi>')}
 const s=exports.stat[k]||={max:0,n:0,rusak:0};
 if(k==='alih'){r.writeHead(302,{Location:`http://127.0.0.1:${port}/biasa/alih.bin`});return r.end()}
 if(k==='kuki'&&!/masuk=ya/.test(q.headers.cookie||'')){r.writeHead(403);return r.end()}
 if(k==='dua'&&(live[k]||0)>=3){s.rusak++;r.writeHead(503);return r.end()}
 let a=0,b=SIZE-1,m=/bytes=(\d+)-(\d*)/.exec(q.headers.range||'');const h={'content-type':'application/octet-stream','etag':k==='ganti'&&m&&+m[1]>0?'"b"':'"a"','last-modified':'Mon, 01 Jan 2024 00:00:00 GMT'};
 if(m&&k!=='tanpa'){a=+m[1];if(m[2])b=Math.min(+m[2],b);h['content-range']=`bytes ${a}-${b}/${SIZE}`;h['accept-ranges']='bytes'}
 h['content-length']=b-a+1;r.writeHead(h['content-range']?206:200,h);
 live[k]=(live[k]||0)+1;s.n++;s.max=Math.max(s.max,live[k]);let at=a,mati=false;const akhir=()=>{if(!mati){mati=true;live[k]--;clearInterval(t)}};
 const t=setInterval(()=>{if(r.writableLength>2e6)return;const e=Math.min(b+1,at+rate/20);r.write(data.subarray(at,e));at=e;if(k==='putus'&&b-a>1000&&at-a>1.5e6&&Math.random()<.12&&s.rusak<6){s.rusak++;r.destroy()}if(at>b){r.end();akhir()}},50);r.on('close',akhir)}).listen(port,'127.0.0.1');
