"""Convert site previews from the already-approved game art without changing the game."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
import json
import sys
from PIL import Image

root = Path(sys.argv[1])
catalog_path = root / 'catalog.json'
data = json.loads(catalog_path.read_text(encoding='utf8'))

def convert(path):
    source = root / path
    with Image.open(source) as image:
        image.load()
        if path.startswith(('qa/', 'assets/r11art/menu', 'assets/city/panorama-')) or source.stat().st_size < 24_000:
            return path, path, sha256(source.read_bytes()).hexdigest()
        size = 440 if '/boss-cards/' in path or '/pet-r134/' in path or '/cards/' in path else 370
        image.thumbnail((size, size), Image.Resampling.LANCZOS)
        candidate = source.with_suffix('.portal.webp')
        image.save(candidate, 'WEBP', quality=82, method=5)
    if candidate.stat().st_size >= source.stat().st_size:
        candidate.unlink()
        return path, path, sha256(source.read_bytes()).hexdigest()
    target = source.with_suffix('.webp')
    source.unlink()
    candidate.replace(target)
    return path, target.relative_to(root).as_posix(), sha256(target.read_bytes()).hexdigest()

with ThreadPoolExecutor(max_workers=4) as pool:
    assets = list(pool.map(convert, data['assets']))

mapping = {f'snapshot/{old}': f'snapshot/{new}' for old,new,_ in assets}
def replace(value):
    if isinstance(value,str):
        return mapping.get(value,value)
    if isinstance(value,list):
        return [replace(x) for x in value]
    if isinstance(value,dict):
        return {key:replace(x) for key,x in value.items()}
    return value

data = replace(data)
data['assets'] = {new:digest for old,new,digest in assets}
catalog_path.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(f"{len(assets)} images, {sum((root / p).stat().st_size for p in data['assets']) / 1024**2:.1f} MiB")
