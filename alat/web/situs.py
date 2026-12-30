# Susun ../landing untuk flowbrowser.web.app. Unduhan tetap diambil dari Cloudflare (satu sumber dengan pembaruan otomatis).
# Pakai: python alat/web/situs.py D:/tmp/flow-web, lalu dari folder itu: firebase deploy --only hosting --project putraazzamelfathin
import json,shutil,sys
from pathlib import Path
R=Path(__file__).resolve().parents[2]; T=Path(sys.argv[1])
ASAL='https://putraazzamelfathin.pages.dev/browser/'; SITUS='https://flowbrowser.web.app/'
shutil.copytree(R.parent/'landing',T/'public',ignore=shutil.ignore_patterns('unduh'))
f=T/'public/index.html'; s=f.read_text(encoding='utf8')
def ganti(a,b):
    global s
    assert s.count(a)==1,(s.count(a),a); s=s.replace(a,b)
ganti('fetch(`unduh/',f'fetch(`{ASAL}unduh/'); ganti('href="unduh/',f'href="{ASAL}unduh/')
# Jatah gratis Firebase Hosting 360 MB per hari, sedangkan halaman ini sekitar 1 MB. Gambar dan huruf diambil dari Cloudflare yang tidak dibatasi; kalau gagal, gambar kembali ke salinan di sini.
s=s.replace('="assets/',f'="{ASAL}assets/').replace('url(assets/',f'url({ASAL}assets/')
ganti('<body>',f'<body>\n<script>addEventListener("error",(e)=>{{const i=e.target;if(i.tagName==="IMG"&&i.src.startsWith("{ASAL}"))i.src=i.src.replace("{ASAL}","/")}},true)</script>')
ganti('<link rel="icon"',f'<meta name="google-site-verification" content="VH04b5JjgBfSWVWbNDHb02nS3-nvRR2TgGz6Ha7CAHA" />\n<link rel="canonical" href="{SITUS}">\n<meta property="og:url" content="{SITUS}">\n<meta name="twitter:card" content="summary_large_image">\n<link rel="icon"')
f.write_text(s,encoding='utf8',newline='\n')
aman=[{'key':'X-Content-Type-Options','value':'nosniff'},{'key':'X-Frame-Options','value':'DENY'},{'key':'Referrer-Policy','value':'strict-origin-when-cross-origin'}]
json.dump({'hosting':{'site':'flowbrowser','public':'public','ignore':['**/.*'],'headers':[{'source':'**','headers':aman},{'source':'assets/**','headers':[{'key':'Cache-Control','value':'public, max-age=86400'}]}]}},open(T/'firebase.json','w'),indent=1)
