import glob
import os
import pathlib
import subprocess
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
D = os.path.join(HERE, 'acts')
N, S, MS = 50, 256, 44
CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
names = sys.argv[1:] or [os.path.basename(p)[:-5] for p in sorted(glob.glob(D + '/?-*.html'))]


def frames(name):
    im = Image.open(os.path.join(D, name + '.png')).convert('RGBA')
    return [im.crop((i % 10 * S, i // 10 * S, (i % 10 + 1) * S, (i // 10 + 1) * S)) for i in range(N)]


for name in names:
    png = os.path.join(D, name + '.png')
    subprocess.run([
        CHROME, '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
        '--force-device-scale-factor=1', '--user-data-dir=' + os.path.join(HERE, 'prof'),
        '--default-background-color=00000000', f'--window-size={S * 10},{S * 5 + 200}',
        f'--screenshot={png}', pathlib.Path(D, name + '.html').as_uri(),
    ], capture_output=True, timeout=90)
    fr = frames(name)
    fr[0].save(os.path.join(D, name + '.webp'), save_all=True, append_images=fr[1:], duration=MS, loop=0, quality=84, method=4)
    print(name, os.path.getsize(os.path.join(D, name + '.webp')) // 1024, 'KB', flush=True)

ORDER = ['laugh', 'love', 'wow', 'cry', 'angry', 'clap', 'fire', 'cool']
PICK = [0, 7, 11, 15, 19, 25, 33, 43]
for s in 'ab':
    o = Image.new('RGB', (8 * 110, 8 * 110), (15, 106, 78) if s == 'a' else (36, 50, 111))
    for r, name in enumerate(ORDER):
        fr = frames(f'{s}-{name}')
        for c, i in enumerate(PICK):
            f = fr[i].resize((106, 106), Image.LANCZOS)
            o.paste(f, (c * 110 + 2, r * 110 + 2), f)
    o.save(os.path.join(HERE, f'sheet-{s}.png'))
