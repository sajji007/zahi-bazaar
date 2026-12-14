"""Preview the adaptive launcher icon under circle, square and rounded-square masks + small favicons.
Usage: python3 -I preview_icon_masks.py <generated-dir> <out.png>"""
import sys, os
from PIL import Image, ImageDraw
g, out = sys.argv[1], sys.argv[2]
fg = Image.open(os.path.join(g, 'android/mipmap-xxxhdpi/ic_launcher_foreground.png')).convert('RGBA')
S = fg.size[0]
full = Image.new('RGBA', (S, S), (255, 255, 255, 255)); full.alpha_composite(fg)
# launchers show the inner 72/108 of the layer
inset = int(S * 18 / 108); view = full.crop((inset, inset, S - inset, S - inset)).resize((192, 192), Image.LANCZOS)
sheet = Image.new('RGBA', (192 * 3 + 40 * 4 + 200, 260), (60, 60, 60, 255))
def masked(kind):
    m = Image.new('L', (192, 192), 0); d = ImageDraw.Draw(m)
    if kind == 'circle': d.ellipse((0, 0, 191, 191), fill=255)
    elif kind == 'square': d.rectangle((0, 0, 191, 191), fill=255)
    else: d.rounded_rectangle((0, 0, 191, 191), radius=42, fill=255)
    o = Image.new('RGBA', (192, 192), (0, 0, 0, 0)); o.paste(view, (0, 0), m); return o
x = 40
for k in ('circle', 'square', 'rounded'):
    sheet.alpha_composite(masked(k), (x, 30)); x += 232
for i, f in enumerate(['web/favicon-16x16.png', 'web/favicon-32x32.png', 'android/mipmap-mdpi/ic_launcher.png']):
    im = Image.open(os.path.join(g, f)).convert('RGBA')
    sheet.alpha_composite(im, (x, 30 + i * 60))
sheet.save(out)
