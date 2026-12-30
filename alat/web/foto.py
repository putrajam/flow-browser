# Potong bingkai jendela dari foto alat/web/foto.js dan simpan sebagai webp 1600x1000 untuk halaman web.
from pathlib import Path
from PIL import Image
R=Path(__file__).resolve().parents[2]
for n in ['beranda','samping','bookmark','alat']:
    m=Image.open(R/f'target/uji/foto/web-{n}.png').convert('RGB'); w,h=m.size
    m.crop(((w-1600)//2,1,(w+1600)//2,1001)).save(R.parent/f'landing/assets/foto/{n}.webp',quality=82,method=6)
