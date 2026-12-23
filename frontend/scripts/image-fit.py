"""
Measures the empty margin inside every hosted product photo and writes frontend/src/data/image-fit.json:
for each photo whose product fills less than ~90% of its square, a zoom and an offset that make the product
fill about 92% of the square and sit in its centre. The phone product cards use it (components/home/
ProductRow.jsx) so small-looking products show at a similar size without being stretched or cropped.

Run again after adding or replacing photos in frontend/public/img (needs Python 3 with Pillow):
    python frontend/scripts/image-fit.py
"""
import json
import re
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
IMAGES = ROOT / 'public' / 'img'
OUT = ROOT / 'src' / 'data' / 'image-fit.json'

TARGET = 0.92    # share of the square the product should fill
MAX_ZOOM = 1.6   # never enlarge more than this (protects pale products the detection may under-measure)
MARGIN = 0.03    # added around the detected product, as a share of the square
THRESHOLD = 14   # colour difference from the background that counts as product


def measure(path):
    image = Image.open(path).convert('RGB')
    width, height = image.size
    # Background colour: the average of the four corners.
    corners = [image.getpixel(p) for p in [(0, 0), (width - 1, 0), (0, height - 1), (width - 1, height - 1)]]
    background = tuple(sum(c[i] for c in corners) // 4 for i in range(3))
    diff = ImageChops.difference(image, Image.new('RGB', image.size, background)).convert('L')
    # Ignore specks: a pixel counts only when its 3x3 neighbourhood also differs.
    mask = diff.point(lambda v: 255 if v > THRESHOLD else 0).filter(ImageFilter.MinFilter(3))
    box = mask.getbbox()
    if not box:
        return None
    side = max(width, height)  # the photo is shown "contain" in a square, so measure against its long side
    left, top, right, bottom = box
    fill = max(right - left, bottom - top) / side + 2 * MARGIN
    if fill >= TARGET - 0.02:
        return None
    zoom = min(TARGET / fill, MAX_ZOOM)
    # Offset of the product's centre from the square's centre, in % of the square, undone after zooming.
    dx = ((left + right) / 2 - width / 2) / side * 100
    dy = ((top + bottom) / 2 - height / 2) / side * 100
    return [round(zoom, 2), round(-dx * zoom, 1), round(-dy * zoom, 1)]


def main():
    files = {}
    for path in IMAGES.glob('*.webp'):
        match = re.match(r'(.+)-(\d+)\.webp$', path.name)
        if match:
            name, size = match.group(1), int(match.group(2))
            if size <= 640 and size > files.get(name, (0, None))[0]:
                files[name] = (size, path)
    fit = {}
    for name, (_, path) in sorted(files.items()):
        result = measure(path)
        if result and result[0] > 1.03:
            fit[name] = result
    OUT.write_text(json.dumps(fit, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf-8')
    print(f'{len(files)} photos measured, {len(fit)} get a zoom -> {OUT.relative_to(ROOT)}')


if __name__ == '__main__':
    main()
