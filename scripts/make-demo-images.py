# Makes the illustrated product pictures used by the DEMO data only (db/seed/demo-images/<slug>.jpg).
# They are drawings (an emoji on a coloured card), clearly marked "Demo image", never photos of real products.
# Emoji: Noto Color Emoji (SIL Open Font License). Run: python3 scripts/make-demo-images.py
import re, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(__file__).resolve().parent.parent / 'db' / 'seed' / 'demo-images'
EMOJI = '/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf'
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
REG = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'

# (English title exactly as in seed-demo.ts, emoji, two background colours)
ITEMS = [
  ('Basmati Rice 5 kg', '🍚', '#FFF3E0', '#FFE0B2'), ('Cooking Oil 1 litre', '🫒', '#FFFDE7', '#FFF59D'),
  ('Sugar 1 kg', '🧂', '#F3F5F8', '#DCE3EE'), ('Black Tea 950 g', '🍵', '#E8F5E9', '#C8E6C9'),
  ('Daal Masoor 1 kg', '🫘', '#FBE9E7', '#FFCCBC'), ('Mineral Water 1.5 litre', '💧', '#E3F2FD', '#BBDEFB'),
  ('Fast Charger 25W', '🔌', '#ECEFF1', '#CFD8DC'), ('USB Type-C Cable 1 m', '🔗', '#E8EAF6', '#C5CAE9'),
  ('Wireless Earbuds', '🎧', '#EDE7F6', '#D1C4E9'), ('Power Bank 10000 mAh', '🔋', '#E0F2F1', '#B2DFDB'),
  ('Phone Back Cover', '📱', '#E1F5FE', '#B3E5FC'), ("Men's Shalwar Kameez Wash & Wear", '👔', '#E3F2FD', '#90CAF9'),
  ('Ladies Lawn 3 Piece', '👗', '#FCE4EC', '#F8BBD0'), ('Kids Cotton Kurta', '👕', '#FFF8E1', '#FFECB3'),
  ('Pressure Cooker 5 litre', '🍲', '#EFEBE9', '#D7CCC8'), ('Non-stick Frying Pan', '🍳', '#FFF3E0', '#FFCC80'),
  ('LED Bulb 12W', '💡', '#FFFDE7', '#FFF176'), ('School Notebook Pack (5)', '📒', '#F1F8E9', '#DCEDC8'),
  ('Zahi Bazaar Tote Bag', '🛍️', '#E3EAF7', '#B9CBEA'), ('Zahi Bazaar Water Bottle', '🥤', '#E3EAF7', '#B9CBEA'),
]

def slug(s: str) -> str: return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')

def hexrgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))

def emoji_img(ch: str, size: int) -> Image.Image:
  f = ImageFont.truetype(EMOJI, 109)  # the colour emoji font only draws at 109 px
  im = Image.new('RGBA', (160, 160), (0, 0, 0, 0))
  ImageDraw.Draw(im).text((80, 80), ch, font=f, embedded_color=True, anchor='mm')
  im = im.crop(im.getbbox())
  r = size / max(im.size)
  return im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)

def card(title: str, ch: str, c1: str, c2: str) -> Image.Image:
  W = H = 640
  a, b = hexrgb(c1), hexrgb(c2)
  img = Image.new('RGB', (W, H))
  px = img.load()
  for y in range(H):
    for x in range(W):
      t = (x + y) / (W + H)
      px[x, y] = tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))
  d = ImageDraw.Draw(img)
  d.ellipse((150, 90, 490, 430), fill=(255, 255, 255))
  e = emoji_img(ch, 230)
  img.paste(e, ((W - e.width) // 2, 260 - e.height // 2), e)
  f = ImageFont.truetype(BOLD, 34)
  words, lines, cur = title.split(), [], ''
  for w in words:
    nxt = (cur + ' ' + w).strip()
    if d.textlength(nxt, font=f) > 560 and cur: lines.append(cur); cur = w
    else: cur = nxt
  lines.append(cur)
  y = 470 if len(lines) == 1 else 452
  for ln in lines[:2]:
    d.text((W // 2, y), ln, font=f, fill=(16, 37, 76), anchor='mm'); y += 42
  # small marker so nobody mistakes it for a real product photo
  s = ImageFont.truetype(REG, 20)
  d.rounded_rectangle((W - 170, H - 52, W - 18, H - 18), radius=14, fill=(232, 121, 24))
  d.text((W - 94, H - 35), 'Demo image', font=s, fill=(255, 255, 255), anchor='mm')
  d.text((22, H - 35), 'Zahi Bazaar', font=s, fill=(22, 73, 165), anchor='lm')
  return img

if __name__ == '__main__':
  OUT.mkdir(parents=True, exist_ok=True)
  for t, ch, c1, c2 in ITEMS:
    card(t, ch, c1, c2).save(OUT / f'{slug(t)}.jpg', quality=82, optimize=True, progressive=True)
  print(f'{len(ITEMS)} demo images in {OUT}')
