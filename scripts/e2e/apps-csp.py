"""The seller, rider and admin apps put a small script into the site: files made in a page go to the app with fetch(blob:).
Runs that very script (read from MainActivity.java) in a real browser, so a stricter page policy can never break installed apps unnoticed."""
import os, re, sys, base64
from playwright.sync_api import sync_playwright
WEB = os.environ.get('WEB_URL', 'http://localhost:3000')
src = open(os.path.join(os.path.dirname(__file__), '../../apps/admin-android/app/src/main/java/pk/zahi/bazaar/admin/MainActivity.java')).read()
block = src[src.index('String HELP = ') + 14:src.index('private static final String KEY')]
helper = ''.join(m.replace('\\"', '"') for m in re.findall(r'"((?:[^"\\]|\\.)*)"', block))
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width': 390, 'height': 844}, has_touch=True)
    pg.on('console', lambda m: bad.append(m.text) if 'Content Security' in m.text else None)
    pg.goto(WEB + '/seller', wait_until='networkidle')
    pg.evaluate("window.saved=[];window.printed=[];window.ZahiAdmin={save:(n,t,b)=>saved.push([n,t,b]),print:h=>printed.push(h),key(){},loggedOut(){}}")
    pg.evaluate(helper)
    pg.evaluate("()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['a,b'],{type:'text/csv'}));a.download='r.csv';a.click()}")
    pg.evaluate("""()=>new Promise(r=>{const c=document.createElement('canvas');c.width=c.height=20;c.toBlob(x=>{window.open(URL.createObjectURL(x));r()})})""")
    pg.wait_for_timeout(1500)
    saved = pg.evaluate('saved'); pic = pg.evaluate("[...document.images].some(i=>i.src.startsWith('blob:')&&i.naturalWidth===20)")
    b.close()
ok = bool(saved) and saved[0][0] == 'r.csv' and base64.b64decode(saved[0][2]) == b'a,b' and pic and not bad
print('saved', saved, 'picture', pic, 'blocked', bad[:2]); print('APPS CSP', 'PASSED' if ok else 'FAILED'); sys.exit(not ok)
