# Render bagikan.html menjadi landing/assets/foto/bagikan.jpg memakai Chrome tanpa jendela.
import subprocess,tempfile
from pathlib import Path
from PIL import Image
D=Path(__file__).parent; R=D.parents[1]; png=R/'target/uji/bagikan.png'
with tempfile.TemporaryDirectory(dir=R/'target/uji',ignore_cleanup_errors=True) as t:
    subprocess.run([r'C:\Program Files\Google\Chrome\Application\chrome.exe','--headless=new',f'--user-data-dir={t}','--allow-file-access-from-files','--hide-scrollbars','--window-size=1200,900','--virtual-time-budget=4000',f'--screenshot={png}',(D/'bagikan.html').as_uri()],check=True,timeout=50,capture_output=True)
Image.open(png).convert('RGB').crop((0,0,1200,630)).save(R.parent/'landing/assets/foto/bagikan.jpg',quality=86,optimize=True); png.unlink()
