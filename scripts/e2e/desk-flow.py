# Walks the staff, seller and customer screens in a real browser on a local test database:
# every admin page opens without an error, then buying → stock → profit, return → refund, and support → answer are done by pressing the real buttons.
#   ADMIN_ID, ADMIN_PASSWORD, DEMO_PASSWORD, OUT, CHROME   (local test values only)
import base64, hashlib, hmac, json, os, re, struct, sys, time, urllib.request
from playwright.sync_api import sync_playwright
A = os.environ.get('API', 'http://127.0.0.1:8787') + '/v1'; W = os.environ.get('WEB', 'http://127.0.0.1:3000'); OUT = os.environ.get('OUT', '/tmp'); os.makedirs(OUT, exist_ok=True)
def api(m, p, b=None, t=None, h=None):
    r = urllib.request.Request(A + p, method=m, data=json.dumps(b).encode() if b is not None else None, headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + t} if t else {}), **(h or {})})
    try: return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e: raise SystemExit(f'{m} {p}: {e.code} {e.read().decode()[:300]}')
def totp(s):
    k = base64.b32decode(s + '=' * (-len(s) % 8)); m = hmac.new(k, struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = m[-1] & 15
    return str((struct.unpack('>I', m[o:o + 4])[0] & 0x7fffffff) % 10**6).zfill(6)
l = api('POST', '/auth/login', {'identifier': os.environ['ADMIN_ID'], 'password': os.environ['ADMIN_PASSWORD']})
sec = api('POST', '/auth/mfa/setup', {}, l['accessToken'])['secret']; adm = api('POST', '/auth/mfa/verify', {'code': totp(sec)}, l['accessToken'])['accessToken']
pw = os.environ['DEMO_PASSWORD']; login = lambda n: api('POST', '/auth/login', {'identifier': n, 'password': pw})['accessToken']
PAGES = ['', '/store', '/work', '/orders', '/sellers', '/products', '/catalogue', '/returns', '/support', '/people', '/commission', '/finance', '/coupons', '/fees', '/official-store', '/official-store/business', '/categories', '/banners', '/pages', '/couriers',
         '/config', '/legal', '/cities', '/settings', '/features', '/roles', '/audit', '/trash', '/backups', '/reports']
bad = []; tag = str(int(time.time()))[-5:]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
    def page(token, phone=True, answer='Test ke liye'):
        c = b.new_context(viewport={'width': 390, 'height': 844} if phone else {'width': 1366, 'height': 900}, is_mobile=phone, accept_downloads=True)
        c.add_init_script(f"sessionStorage.zb_access='{token}';if(!localStorage.zb_city){{localStorage.zb_city='khairpur-tamewali'}};localStorage.zb_locale='en'"); g = c.new_page(); g.answer = answer
        g.on('pageerror', lambda e: bad.append(f'{g.url}: {e}')); g.on('dialog', lambda d: d.accept(g.answer) if d.type == 'prompt' else d.accept()); return g
    for phone in (True, False):
        g = page(adm, phone)
        for x in PAGES:
            time.sleep(1.2)  # a person does not open 27 pages in 20 seconds; the server allows 300 questions a minute
            g.goto(W + '/admin' + x, wait_until='networkidle'); e = g.locator('.alert.err').all_inner_texts()
            over = g.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth')
            if e or over > 1 or 'This page could not be found' in g.content(): bad.append(f'/admin{x} phone={phone}: {e} overflow={over}')
        g.screenshot(path=f'{OUT}/desk-{"phone" if phone else "wide"}.png')
    time.sleep(45)
    # ---- buying for the Official Store
    st = api('GET', '/admin/official-store', t=adm)['store']; cats = api('GET', '/categories')['categories']
    pr = api('POST', f"/seller/{st['seller_id']}/products", {'categoryId': cats[0]['id'], 'titleEn': f'Zahi Bottle {tag}', 'variants': [{'sku': f'ZB-{tag}', 'price': 100000, 'stock': 0}]}, adm)
    g = page(adm, False); g.goto(W + '/admin/official-store/business', wait_until='networkidle'); tab = lambda t: g.get_by_role('tab', name=re.compile('^' + t)).click()
    tab('Suppliers'); g.get_by_label('Supplier ka naam').fill(f'Supplier {tag}'); g.get_by_role('button', name='Shamil karein').click(); g.get_by_text('Supplier likh liya').wait_for()
    tab('Khareedari'); g.get_by_label('Supplier', exact=True).select_option(label=f'Supplier {tag}'); g.get_by_label('Product', exact=True).select_option(label=f'Zahi Bottle {tag} · ZB-{tag}'); g.get_by_label('Kitne', exact=True).fill('10'); g.get_by_label('Ek ki khareed Rs').fill('400')
    g.get_by_role('button', name='Order likhein').click(); g.get_by_text('Purchase order ban gaya').wait_for(); g.get_by_role('button', name='Kholein').first.click(); g.get_by_role('button', name='Baqi sab likh dein').click(); g.get_by_role('button', name='Maal aa gaya', exact=True).click(); g.get_by_text('Maal stock mein aa gaya').wait_for()
    tab('Stock'); row = g.locator('tr', has_text=f'ZB-{tag}'); assert 'Rs 400' in row.inner_text() and '10' in row.inner_text(), row.inner_text(); g.screenshot(path=f'{OUT}/business-stock.png', full_page=True)
    tab('Kharche'); g.get_by_label('Rs', exact=True).fill('250'); g.get_by_role('button', name='Kharcha likhein').click(); g.get_by_text('Kharcha likh liya').wait_for()
    tab('Suppliers'); g.locator('tr', has_text=f'Supplier {tag}').get_by_role('button', name='Hisab aur payment').click(); g.get_by_label('Kitne diye (Rs)').fill('1000'); g.get_by_role('button', name='Payment likhein').click(); g.get_by_text('Payment hisab mein likh di').wait_for()
    tab('Munafa'); g.get_by_text('Asal munafa').wait_for(); g.screenshot(path=f'{OUT}/business-profit.png', full_page=True)
    m = page(adm); m.goto(W + '/admin/official-store/business', wait_until='networkidle'); m.screenshot(path=f'{OUT}/business-phone.png')
    # ---- a customer gets an order, returns it, the shop agrees, the refund is paid
    own, cus = login(os.environ.get('SELLER', '03000000012')), login(os.environ.get('CUSTOMER', '03000000001'))
    sid = api('GET', '/seller/mine', t=own)['sellers'][0]['id']; its = [x for x in api('GET', f'/seller/{sid}/products?status=published&limit=50', t=own)['products'] if x['variants'][0]['onHand'] - x['variants'][0]['reserved'] > 1]
    city = next(c for c in api('GET', '/cities')['cities'] if c['slug'] == 'khairpur-tamewali'); areas = api('GET', '/cities/khairpur-tamewali/areas')['areas']; o = None
    for it in its:
        for a in areas[:40]:
            opt = api('GET', f"/delivery-options/{it['variants'][0]['id']}?city={city['slug']}&area={a['id']}")['options']
            if any(q['method'] == 'seller_delivery' for q in opt): break
        else: continue
        d = api('GET', f"/products/{it['slug']}?city={city['slug']}")
        if not d['returnPolicy']['returnable']: continue
        o = api('POST', '/checkout/place', {'guest': {'name': 'Test Customer', 'phone': '03000000001', 'cityId': city['id'], 'areaId': a['id'], 'line1': 'House 1, test'}, 'paymentMethod': 'cod', 'items': [{'variantId': it['variants'][0]['id'], 'qty': 1, 'method': 'seller_delivery'}]}, cus, {'idempotency-key': 'desk-' + tag + '-key'}); break
    assert o, 'no returnable product found'
    so = api('GET', f"/orders/{o['orderId']}", t=cus)['sellerOrders'][0]
    for to in ['confirmed', 'preparing', 'assigned_for_delivery', 'out_for_delivery', 'delivered']: api('POST', f"/seller/{sid}/orders/{so['id']}/status", {'to': to, **({'code': so['confirmationCode']} if to == 'delivered' else {})}, own)
    c = page(cus); c.goto(f"{W}/orders/{o['orderId']}", wait_until='networkidle'); c.get_by_role('button', name='Return something').click(); c.get_by_label('Reason').select_option(label='Damaged or broken'); c.screenshot(path=f'{OUT}/return-box.png'); c.get_by_role('button', name='Send request').click(); c.get_by_text('The shop is looking at your return').wait_for()
    s = page(own); s.goto(W + '/seller', wait_until='networkidle'); s.get_by_role('tab', name=re.compile('Wapsi')).click(); s.get_by_role('button', name='Wapsi maan li').first.click(); s.get_by_text('Wapsi maan li', exact=True).first.wait_for(); s.screenshot(path=f'{OUT}/seller-returns.png')
    for t in ['Hisab', 'Coupons', 'Raaye', 'Team', 'Products']: s.get_by_role('tab', name=re.compile(t)).click(); s.wait_for_load_state('networkidle'); s.screenshot(path=f'{OUT}/seller-{t}.png')
    g.goto(W + '/admin/returns', wait_until='networkidle'); g.get_by_role('tab', name=re.compile('Raqam')).click(); g.locator('.card', has_text=so['sub_number']).get_by_role('button', name='De di').click(); g.get_by_text('Refund likh liya').wait_for()
    c.reload(wait_until='networkidle'); c.get_by_text('Your money was paid back').wait_for()
    # ---- help, saved items, search with a price
    c.goto(W + '/support', wait_until='networkidle'); c.get_by_label('In short').fill(f'Question {tag}'); c.get_by_label('Tell us more').fill('Where is my order?'); c.get_by_role('button', name='Send').click(); c.get_by_text('We got your message').wait_for()
    g.goto(W + '/admin/support', wait_until='networkidle'); g.get_by_text(f'Question {tag}').click(); g.get_by_label('Jawab', exact=True).fill('It is on the way.'); g.get_by_role('button', name='Jawab bhejein').click(); g.get_by_text('Jawab bhej diya').wait_for(); g.screenshot(path=f'{OUT}/support.png')
    c.reload(wait_until='networkidle'); c.get_by_text(f'Question {tag}').click(); c.get_by_text('It is on the way.').wait_for()
    c.goto(f"{W}/p/{it['slug']}", wait_until='networkidle')
    if c.get_by_role('button', name=re.compile('Save for later')).count(): c.get_by_role('button', name=re.compile('Save for later')).click(); c.goto(W + '/wishlist', wait_until='networkidle'); c.get_by_text(it['title_en']).first.wait_for(); c.screenshot(path=f'{OUT}/wishlist.png'); print('wishlist OK')
    c.goto(W + '/search', wait_until='networkidle'); n = c.locator('.pcard').count(); c.get_by_label('Highest price').fill('100'); c.get_by_role('button', name='Set price').click(); c.wait_for_load_state('networkidle'); c.wait_for_timeout(400); print('search', n, '→', c.locator('.pcard').count()); c.screenshot(path=f'{OUT}/search.png')
    c.goto(W + '/city/khairpur-tamewali', wait_until='networkidle'); c.get_by_text('Start shopping in').wait_for(); c.screenshot(path=f'{OUT}/city.png')
    # ---- the owner opens the Official Store in the seller screens; a flash sale changes the price everywhere
    q = page(adm); q.goto(W + '/seller', wait_until='networkidle'); q.get_by_text('Zahi Tech (platform-owned store)').first.wait_for(); q.get_by_role('tab', name=re.compile('Products')).click(); q.get_by_role('button', name='Edit').first.wait_for(); q.screenshot(path=f'{OUT}/official-products.png')
    api('POST', f"/seller/{sid}/products/{it['id']}/flash-sale", {'percentOff': 10, 'endsAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(time.time() + 7200))}, own)
    c.goto(f"{W}/p/{it['slug']}", wait_until='networkidle'); c.get_by_text('Flash sale: this price until').wait_for(); c.goto(W + '/', wait_until='networkidle'); c.get_by_text('Flash Sale').first.wait_for(); c.get_by_text('Recently Viewed').wait_for(); c.screenshot(path=f'{OUT}/home.png', full_page=True)
    api('DELETE', f"/seller/{sid}/products/{it['id']}/flash-sale", None, own)
    # ---- a page and an announcement made by the owner show on the website
    g.goto(W + '/admin/pages', wait_until='networkidle'); g.get_by_role('button', name='Naya page').click(); g.get_by_label('Title (English)').fill(f'About {tag}'); g.get_by_role('button', name='+ Likhai').click(); g.get_by_label('English', exact=True).fill('We sell from local shops.'); g.get_by_role('button', name='Mehfooz karein').click(); g.locator('.card', has_text=f'About {tag}').get_by_role('button', name='Live karein').click(); g.get_by_text('Live ho gaya').wait_for()
    c.goto(f'{W}/pages/about-{tag}', wait_until='networkidle'); c.get_by_text('We sell from local shops.').wait_for()
    g.goto(W + '/admin/config/website.announcement', wait_until='networkidle'); g.get_by_label('Website ke upar yeh lakeer dikhayein').check(); g.get_by_label('Paigham (English)').fill(f'Eid sale {tag}'); g.get_by_role('button', name='Save draft', exact=False).first.click(); g.get_by_text('Draft saved').wait_for(); g.get_by_role('button', name='Publish', exact=False).first.click(); g.wait_for_load_state('networkidle'); g.wait_for_timeout(600)
    v = page(cus); v.goto(W + '/', wait_until='networkidle'); v.get_by_text(f'Eid sale {tag}').wait_for()  # a new visitor sees it at once; an open tab follows within a minute
    g.goto(W + '/admin/config/homepage', wait_until='networkidle'); g.get_by_text('Sheher ki dukaanein').first.wait_for(); g.screenshot(path=f'{OUT}/homepage-form.png'); m.goto(W + '/admin/config/homepage', wait_until='networkidle'); assert m.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth') <= 1
    b.close()
html = urllib.request.urlopen(f"{W}/p/{it['slug']}").read().decode(); assert it['title_en'].split()[0] in re.search('<title>(.*?)</title>', html).group(1) and 'application/ld+json' in html
sm = urllib.request.urlopen(W + '/sitemap.xml').read().decode(); assert '/p/' in sm and '/city/' in sm and '/store/' in sm
print('all steps done; problems:', bad or 'none'); sys.exit(1 if bad else 0)
