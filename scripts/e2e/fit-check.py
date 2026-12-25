# Every page must fit the phone: nothing wider than the screen, no text cut off, the news box fully inside.
# usage: fit-check.py [site] [api]   (local test copy with the demo data; ADMIN_EMAIL/ADMIN_PASSWORD/ADMIN_TOTP_FILE for the admin pages)
import base64, functools, hashlib, hmac, json, os, struct, sys, time, urllib.request
from playwright.sync_api import sync_playwright
W = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3000'; A = sys.argv[2] if len(sys.argv) > 2 else 'http://127.0.0.1:8787'
print = functools.partial(print, flush=True)
def get(p): return json.load(urllib.request.urlopen(A + '/v1' + p))
def login(phone):
    r = urllib.request.Request(A + '/v1/auth/login', data=json.dumps({'identifier': phone, 'password': 'Ci-Demo-Only-2026'}).encode(), headers={'content-type': 'application/json'})
    return json.load(urllib.request.urlopen(r))['accessToken']
def totp(k): h = hmac.new(base64.b32decode(k + '=' * (-len(k) % 8)), struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = h[-1] & 15; return str((struct.unpack('>I', h[o:o + 4])[0] & 0x7fffffff) % 10**6).zfill(6)
CITY = [c for c in get('/cities')['cities'] if c['slug'] == 'khairpur-tamewali'][0]
item = (get(f"/search?q=rice&city={CITY['slug']}").get('items') or [{}])[0].get('slug', '')
PUBLIC = ['/', '/login', '/register', '/forgot', '/categories', '/search?q=rice', f'/p/{item}', '/cart', '/support', '/track', '/get', '/legal/privacy', '/delete-account']
MINE = ['/account', '/account/offers', '/account/requests', '/account/shops', '/search?category=mobiles', '/account/notifications', '/orders', '/wishlist', '/chat', '/cart', '/rider', '/rider/menu']
SHOP = ['/seller'] + [f'/seller?tab={t}' for t in ('orders', 'chat', 'products', 'shop', 'delivery', 'documents', 'earnings', 'money', 'returns', 'coupons', 'offers', 'reviews', 'team')] + ['/seller/menu']
ADMIN = ['/admin' + x for x in ('', '/work', '/orders', '/sellers', '/products', '/people', '/support', '/returns', '/finance', '/couriers', '/features', '/fees', '/commission', '/cities', '/categories', '/coupons', '/offers', '/banners', '/pages', '/legal', '/settings', '/reports', '/audit', '/backups', '/trash', '/roles', '/catalogue', '/config', '/ghanti', '/official-store', '/official-store/business', '/store', '/store?tab=orders')]
# what a person would call "cut off": a visible piece that ends outside the screen and is not inside something that scrolls sideways
LOOK = """() => { const w = innerWidth, bad = []; const sc = e => { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(s.overflowX)) return true; } return false; };
 if (document.documentElement.scrollWidth > w + 1) bad.push('page is ' + document.documentElement.scrollWidth + ' wide');
 for (const e of document.querySelectorAll('body *')) { if (!e.offsetParent && getComputedStyle(e).position !== 'fixed') continue; const r = e.getBoundingClientRect(); if (r.width < 2 || r.height < 2) continue; const s = getComputedStyle(e); if (s.visibility === 'hidden' || s.opacity === '0') continue;
  if ((r.right > w + 1 || r.left < -1) && !sc(e) && bad.length < 4) bad.push('outside: ' + e.tagName + '.' + String(e.className).slice(0, 30) + ' ' + Math.round(r.left) + '..' + Math.round(r.right) + ' "' + (e.textContent || '').trim().slice(0, 24) + '"');
  if (/^(BUTTON|H1|H2|H3|LABEL|A|B|STRONG|SPAN|P|TD|TH)$/.test(e.tagName) && e.scrollWidth > e.clientWidth + 2 && e.clientWidth > 0 && s.overflowX !== 'visible' && s.textOverflow !== 'ellipsis' && !/auto|scroll/.test(s.overflowX) && s.webkitLineClamp === 'none' && bad.length < 4) bad.push('text cut: ' + e.tagName + '.' + String(e.className).slice(0, 30) + ' "' + (e.textContent || '').trim().slice(0, 24) + '"'); }
 const br = document.querySelector('header .brand, .zh-brand, header a[href="/"]'); if (br && br.offsetHeight > 70) bad.push('brand in two lines'); return bad; }"""
bad = 0; pages = 0
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome'))
    def ctx(w, loc, tok=None):
        c = b.new_context(viewport={'width': w, 'height': 780}, is_mobile=True, has_touch=True)
        s = f"localStorage.setItem('zb_city','{CITY['slug']}');localStorage.setItem('zb_city_id','{CITY['id']}');localStorage.setItem('zb_locale','{loc}');"
        if tok: s += f"sessionStorage.setItem('zb_access','{tok}');"
        c.add_init_script(s); return c
    def walk(g, who, w, loc, paths):
        global bad, pages
        for x in paths:
            try: g.goto(W + x, wait_until='networkidle', timeout=20000)
            except Exception: pass
            g.wait_for_timeout(250); pages += 1; r = g.evaluate(LOOK)
            if who in ('mine', 'visitor') and x == '/' and g.locator('.zh-bell, header button[aria-label*="otif"]').count():
                g.locator('.zh-bell, header button[aria-label*="otif"]').first.click(); g.wait_for_timeout(300); r += ['news box: ' + z for z in g.evaluate(LOOK)]
            if r: bad += 1; print(f'{who} {w} {loc} {x}:', *r, sep='\n    ')
    mine, shop = login('03000000001'), login('03000000011')
    for w in (320, 360, 390, 412):
        for loc in ('en', 'ur'):
            for who, tok, paths in (('visitor', None, PUBLIC), ('mine', mine, ['/'] + MINE), ('shop', shop, SHOP)):
                c = ctx(w, loc, tok); walk(c.new_page(), who, w, loc, paths); c.close()
    if os.environ.get('ADMIN_EMAIL'):
        c = ctx(360, 'en'); g = c.new_page(); g.goto(W + '/admin/login', wait_until='networkidle'); g.get_by_label('Email').fill(os.environ['ADMIN_EMAIL']); g.locator('input[type=password]').fill(os.environ['ADMIN_PASSWORD']); g.get_by_role('button', name='Aage').click()
        g.locator('input.otp').wait_for(); g.wait_for_timeout(500); g.locator('input.otp').fill(totp(open(os.environ['ADMIN_TOTP_FILE']).read())); g.get_by_role('button', name='Admin kholein').click(); g.wait_for_url(W + '/admin')
        for w in (320, 360, 412): g.set_viewport_size({'width': w, 'height': 780}); walk(g, 'admin', w, 'en', ADMIN)
    b.close()
print(f'{pages} screens looked at, {bad} with a problem'); sys.exit(1 if bad else 0)
