"""Whole pilot order in a real browser on a LOCAL server with demo data (never the live site):
new customer -> area -> home delivery -> order -> shop accepts and delivers with the code -> review, then the same without an account.
Usage: DEMO_PASSWORD=... OUT=/tmp/shots python3 scripts/e2e/pilot-flow.py   (API on :8787, website on :3000, both with seed-demo data)"""
import json, os, random, re, urllib.request
from playwright.sync_api import sync_playwright
W, A, PW, OUT = 'http://127.0.0.1:3000', 'http://127.0.0.1:8787/v1', os.environ['DEMO_PASSWORD'], os.environ.get('OUT', '/tmp')

def api(method, path, body=None, token=None, **h):
    r = urllib.request.Request(A + path, method=method, data=json.dumps(body).encode() if body is not None else None,
        headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + token} if token else {}), **h})
    try: return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e: raise SystemExit(f'{method} {path}: {e.read().decode()}')

city = next(c for c in api('GET', '/cities')['cities'] if c['slug'] == 'khairpur-tamewali')
items = api('GET', '/search?limit=30', None, None, **{'x-city': city['slug']})['items']
sugar = next(i for i in items if 'Sugar' in i['title_en'])

def deliver(order_no, code):
    t = api('POST', '/auth/login', {'identifier': '03000000011', 'password': PW})['accessToken']
    sid = api('GET', '/seller/mine', token=t)['sellers'][0]['id']
    so = next(o for o in api('GET', f'/seller/{sid}/orders', token=t)['orders'] if o['sub_number'].startswith(order_no))
    for to in ('confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery'): api('POST', f"/seller/{sid}/orders/{so['id']}/status", {'to': to}, t)
    api('POST', f"/seller/{sid}/orders/{so['id']}/status", {'to': 'delivered', 'code': code}, t)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME'))
    errors = []
    def person(locale='en'):
        c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True)
        c.add_init_script(f"if(!localStorage.zb_city){{localStorage.zb_city='{city['slug']}';localStorage.zb_city_id='{city['id']}';localStorage.zb_locale='{locale}'}}")
        pg = c.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept()); return pg
    def snap(pg, n):
        pg.wait_for_timeout(500); pg.screenshot(path=f'{OUT}/{n}.png')
        w = pg.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        if w > 1: errors.append(f'{n}: page is {w}px too wide')
    def buy(pg):
        pg.goto(f"{W}/p/{sugar['slug']}", wait_until='networkidle')
        sel = pg.locator('.dl select'); sel.locator('option').nth(1).wait_for(state='attached'); sel.select_option(index=1)
        pg.get_by_text('Home delivery', exact=True).wait_for()
        pg.get_by_role('button', name=re.compile('Add to cart')).click(); pg.get_by_role('link', name='Go to cart').click(); pg.wait_for_url('**/cart')

    # 1. a new customer
    pg = person(); buy(pg); snap(pg, 'f1-product-to-cart')
    pg.goto(W + '/register?next=/cart', wait_until='networkidle')
    phone = f'0355{random.randint(1000000, 9999999)}'
    pg.locator('main input').nth(0).fill('Test Customer'); pg.locator('main input[type=email]').fill(f'{phone}@example.com'); pg.locator('main input[inputmode=tel]').fill(phone); pg.locator('main input[type=password]').fill('Naya#Gahak2026')
    pg.locator('main button').last.click()
    # with codes by email switched on, the email is confirmed first; "Later" is allowed
    pg.get_by_role('button', name='Later').or_(pg.get_by_label('House and street')).first.wait_for()
    if pg.get_by_role('button', name='Later').count(): pg.get_by_role('button', name='Later').click()
    pg.get_by_label('House and street').fill('House 5, Gali 2'); go = pg.get_by_role('button', name=re.compile(r'Place order · Rs')); go.wait_for(); snap(pg, 'f2-cart')
    assert '260' in go.inner_text(), go.inner_text()   # Rs 160 sugar + Rs 100 delivery
    go.click(); pg.wait_for_url('**/orders/**'); code = pg.locator('.codebox strong').inner_text(); snap(pg, 'f3-order')
    no = re.search(r'ZB\d+-\d+', pg.locator('h1').inner_text()).group(); deliver(no, code); pg.reload(wait_until='networkidle')
    pg.get_by_role('button', name='Write a review').click(); pg.get_by_role('button', name='Send review').click(); pg.get_by_text('You reviewed this').wait_for(); snap(pg, 'f4-delivered')
    pg.goto(W + '/account', wait_until='networkidle'); snap(pg, 'f5-account')
    # 2. searching with a Roman Urdu word
    pg.goto(W + '/search?q=chini', wait_until='networkidle'); pg.get_by_text('Showing results for').wait_for(); snap(pg, 'f6-search')
    # 3. without an account, when the owner has switched that on
    if api('GET', '/flags', None, None, **{'x-city': city['slug']})['flags'].get('guest_checkout'):
        g = person(); buy(g); g.get_by_label('Name', exact=True).fill('Guest Person'); g.get_by_label('Mobile number').fill('03017654321'); g.get_by_label('House and street').fill('Main Bazaar')
        go = g.get_by_role('button', name=re.compile(r'Place order · Rs')); go.wait_for(); go.click(); g.wait_for_url('**/orders/placed**')
        code = g.locator('.codebox strong').inner_text(); no = re.search(r'ZB\d+-\d+', g.locator('h1').inner_text()).group(); snap(g, 'f7-guest-order')
        deliver(no, code); g.goto(W + '/orders', wait_until='networkidle'); g.get_by_text(no).click(); g.locator('.badge.green').wait_for(); print('guest order OK')
    for path in ('/', '/categories', '/track', '/forgot', '/delete-account', '/login', '/register', '/legal/privacy', '/seller'):
        u = person('ur'); u.goto(W + path, wait_until='networkidle'); snap(u, 'u' + path.replace('/', '-'))
    b.close()
print('errors:', errors or 'none'); raise SystemExit(1 if errors else 0)
