"""Generate Zahi Bazaar logo variants from the official logo WITHOUT redesigning it.
Only the outer white background is removed (flood fill from the image border, so the white
ZB lettering inside the orange basket is untouched), then the logo is cropped, padded and resized.
Usage: python3 -I make_logo_assets.py <official-logo.png> <out-dir>
"""
import sys, os, json
from collections import deque
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
im = Image.open(src).convert('RGB')
W, H = im.size
px = im.load()

def near_white(p, t=232):
    return p[0] >= t and p[1] >= t and p[2] >= t

# flood fill background from the border
bg = bytearray(W * H)
q = deque()
for x in range(W):
    for y in (0, H - 1):
        q.append((x, y))
for y in range(H):
    for x in (0, W - 1):
        q.append((x, y))
while q:
    x, y = q.popleft()
    i = y * W + x
    if bg[i] or not near_white(px[x, y]):
        continue
    bg[i] = 1
    if x > 0: q.append((x - 1, y))
    if x < W - 1: q.append((x + 1, y))
    if y > 0: q.append((x, y - 1))
    if y < H - 1: q.append((x, y + 1))

# Enclosed near-white regions whose border is blue (the wheel holes) are background too.
# White regions bordered by orange (the ZB letters) are kept.
seen = bytearray(W * H)
for sy in range(H):
    for sx in range(W):
        i0 = sy * W + sx
        if bg[i0] or seen[i0] or not near_white(px[sx, sy]):
            continue
        comp, border, dq = [], [], deque([(sx, sy)])
        seen[i0] = 1
        while dq:
            x, y = dq.popleft(); comp.append((x, y))
            for nx, ny in ((x-1,y),(x+1,y),(x,y-1),(x,y+1)):
                if 0 <= nx < W and 0 <= ny < H:
                    j = ny * W + nx
                    if seen[j] or bg[j]:
                        continue
                    if near_white(px[nx, ny]):
                        seen[j] = 1; dq.append((nx, ny))
                    else:
                        border.append(px[nx, ny])
        blue = sum(1 for r, g, b in border if b > r + 15)
        if border and blue / len(border) > 0.5:
            for x, y in comp:
                bg[y * W + x] = 1

# alpha: background -> 0; anti-aliased edge pixels next to background get alpha from their whiteness
alpha = Image.new('L', (W, H), 255)
ap = alpha.load()
for y in range(H):
    for x in range(W):
        if bg[y * W + x]:
            ap[x, y] = 0
mask_edge = alpha.filter(ImageFilter.MinFilter(3))
rgba = im.convert('RGBA')
rp = rgba.load()
ep = mask_edge.load()
for y in range(H):
    for x in range(W):
        if ap[x, y] == 0:
            rp[x, y] = (255, 255, 255, 0)
        elif ep[x, y] == 0:
            r, g, b = px[x, y]
            # un-blend from white: alpha = 1 - min channel whiteness
            a = 255 - min(r, g, b)
            a = max(0, min(255, int(a * 1.6)))
            if a > 0:
                f = 255 / a
                rp[x, y] = (max(0, min(255, int(255 - (255 - r) * f))),
                            max(0, min(255, int(255 - (255 - g) * f))),
                            max(0, min(255, int(255 - (255 - b) * f))), a)
            else:
                rp[x, y] = (255, 255, 255, 0)

bbox = rgba.getbbox()
logo = rgba.crop(bbox)
lw, lh = logo.size

def square(img, pad_ratio, bg_color=None, size=1024):
    side = int(max(img.size) / (1 - 2 * pad_ratio))
    canvas = Image.new('RGBA', (side, side), bg_color or (255, 255, 255, 0))
    canvas.alpha_composite(img, ((side - img.size[0]) // 2, (side - img.size[1]) // 2))
    return canvas.resize((size, size), Image.LANCZOS)

written = []
def save(img, rel, **kw):
    p = os.path.join(out, rel)
    os.makedirs(os.path.dirname(p), exist_ok=True)
    img.save(p, **kw)
    written.append(rel)

save(logo, 'zahi-bazaar-logo-transparent.png', optimize=True)
master = square(logo, 0.06)
save(master, 'zahi-bazaar-logo-square-1024.png', optimize=True)
save(master.resize((512, 512), Image.LANCZOS), 'zahi-bazaar-logo-512.webp', quality=92, method=6)
save(master.resize((256, 256), Image.LANCZOS), 'zahi-bazaar-logo-256.png', optimize=True)
save(master.resize((128, 128), Image.LANCZOS), 'zahi-bazaar-logo-128.png', optimize=True)

# Web: favicon + PWA + apple touch (white background, as the original)
white = square(logo, 0.06, (255, 255, 255, 255))
fav = square(logo, 0.02)
save(fav.resize((32, 32), Image.LANCZOS), 'web/favicon-32x32.png')
save(fav.resize((16, 16), Image.LANCZOS), 'web/favicon-16x16.png')
fav.save(os.path.join(out, 'web/favicon.ico'), sizes=[(16, 16), (32, 32), (48, 48)]); written.append('web/favicon.ico')
save(white.resize((180, 180), Image.LANCZOS).convert('RGB'), 'web/apple-touch-icon.png')
save(white.resize((192, 192), Image.LANCZOS), 'web/icon-192.png')
save(white.resize((512, 512), Image.LANCZOS), 'web/icon-512.png')
maskable = square(logo, 0.2, (255, 255, 255, 255))   # logo inside the 80% safe zone
save(maskable.resize((512, 512), Image.LANCZOS), 'web/icon-maskable-512.png')
save(square(logo, 0.04).resize((240, 240), Image.LANCZOS), 'web/logo-header.png', optimize=True)

# Android launcher icons (legacy) + adaptive foreground (108dp, logo inside 66dp safe zone)
for name, s in {'mdpi': 48, 'hdpi': 72, 'xhdpi': 96, 'xxhdpi': 144, 'xxxhdpi': 192}.items():
    save(white.resize((s, s), Image.LANCZOS), f'android/mipmap-{name}/ic_launcher.png')
    fg = square(logo, 0.27)  # whole logo inside the 66dp circular safe zone of the 108dp layer
    fg = fg.resize((int(s * 2.25), int(s * 2.25)), Image.LANCZOS)
    save(fg, f'android/mipmap-{name}/ic_launcher_foreground.png')
save(white.resize((512, 512), Image.LANCZOS).convert('RGB'), 'android/play-store-icon-512.png')
# Android 12+ splash icon: 240dp canvas, shown through a 160dp circle -> logo kept inside that circle
for name, s in {'mdpi': 240, 'hdpi': 360, 'xhdpi': 480, 'xxhdpi': 720, 'xxxhdpi': 960}.items():
    save(square(logo, 0.25).resize((s, s), Image.LANCZOS), f'android/drawable-{name}/splash_icon.png')
# pre-Android-12 splash / in-app splash screen logo
save(square(logo, 0.08).resize((288, 288), Image.LANCZOS), 'android/splash-logo-288.png')
save(square(logo, 0.08).resize((1152, 1152), Image.LANCZOS), 'android/splash-logo-1152.png')

with open(os.path.join(out, 'manifest.json'), 'w') as f:
    json.dump({'source': os.path.basename(src), 'source_size': [W, H], 'logo_bbox': bbox, 'files': written}, f, indent=2)
print(len(written), 'files; bbox', bbox)
