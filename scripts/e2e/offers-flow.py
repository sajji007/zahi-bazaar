# The way people use the offers: a new shop signs the agreement with a finger, the owner approves it and gives the badge, the owner writes the amounts and
# switches coins on, the shop makes a deal, the customer collects a coupon, sees it taken off in the cart and orders.
# usage: like joint-flow.py (local test copy with the demo data; ADMIN_* variables). Pictures go to $SHOTS.
import base64, hashlib, hmac, json, os, struct, time, urllib.request
from playwright.sync_api import sync_playwright
W = 'http://127.0.0.1:3000'; A = 'http://127.0.0.1:8787/v1'; T = str(int(time.time()))[-7:]; OUT = os.environ.get('SHOTS', '/tmp'); PIC = os.path.join(os.path.dirname(__file__), '../../apps/web/public/brand/icon-512.png')
def totp(k): h = hmac.new(base64.b32decode(k + '=' * (-len(k) % 8)), struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = h[-1] & 15; return str((struct.unpack('>I', h[o:o + 4])[0] & 0x7fffffff) % 10**6).zfill(6)
KEY = open(os.environ['ADMIN_TOTP_FILE']).read(); used = ['']
def code():
    while totp(KEY) == used[0]: time.sleep(1)
    used[0] = totp(KEY); return used[0]
def call(m, p, b=None, t=None):
    r = urllib.request.Request(A + p, data=None if b is None else json.dumps(b).encode(), method=m, headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + t} if t else {})}); return json.load(urllib.request.urlopen(r))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome')); errs = []
    def page(tok=None):
        c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1.5, is_mobile=True, has_touch=True)
        c.add_init_script("localStorage.setItem('zb_city','khairpur-tamewali');localStorage.setItem('zb_locale','en');localStorage.setItem('zb_theme','light');" + (f"sessionStorage.setItem('zb_access','{tok}');" if tok else ''))
        g = c.new_page(); g.set_default_timeout(15000); g.on('pageerror', lambda e: errs.append(str(e)[:200])); g.on('console', lambda m: errs.append(m.text[:200]) if 'Content Security Policy' in m.text else None); return g
    def pdf(pg, n):
        """The agreement as a file: a real PDF with several pages."""
        with pg.expect_download() as d: pg.locator('.agr').get_by_role('button', name='Download karein (PDF)').click()
        f = os.path.join(OUT, n + '.pdf'); d.value.save_as(f); b = open(f, 'rb').read()
        assert b.startswith(b'%PDF-1.4') and b.rstrip().endswith(b'%%EOF') and b.count(b'/Type/Page/') >= 3, 'agreement PDF'; print('OK: agreement PDF', n, len(b))
    def shot(g, n, full=False): g.wait_for_timeout(500); g.screenshot(path=f'{OUT}/{n}.jpg', type='jpeg', quality=82, full_page=full)
    # a new shop
    reg = call('POST', '/auth/register', {'fullName': 'Agreement Test', 'phone': '0302' + T, 'password': 'Shop-Test-2026'}); tok = reg['accessToken']; city = [c for c in call('GET', '/cities')['cities'] if c['slug'] == 'khairpur-tamewali'][0]['id']
    sid = call('POST', '/seller/register', {'businessName': 'Agreement Shop ' + T, 'ownerName': 'Muhammad Aslam', 'contactPhone': '0302' + T, 'cityId': city, 'shopAddress': 'Main Bazaar, Shop 7', 'storeName': 'Agreement Shop ' + T}, tok)['sellerId']
    s = page(tok); s.goto(W + '/seller', wait_until='networkidle'); s.get_by_role('button', name='Parhein aur dastkhat karein').click(); s.wait_for_timeout(400); s.locator('.agr').scroll_into_view_if_needed(); shot(s, 'a1-read'); pdf(s, 'a1-not-signed')
    s.get_by_label('Aap ka poora naam').fill('Muhammad Aslam'); pad = s.locator('.signpad svg'); pad.scroll_into_view_if_needed(); done = s.get_by_role('button', name='Dastkhat mukammal karein'); assert done.is_disabled()
    bx = pad.bounding_box(); s.mouse.move(bx['x'] + 40, bx['y'] + 80); s.mouse.down()
    for i in range(48): s.mouse.move(bx['x'] + 40 + i * 5, bx['y'] + 62 + (30 if i % 6 < 3 else -18) * (1 - i / 70)); s.wait_for_timeout(4)
    s.mouse.up(); assert done.is_disabled(), 'could be signed without the ticks'
    s.get_by_label('Main ne agreement parh liya').check(); s.get_by_label('Meri umar 18 saal').check(); shot(s, 'a2-sign'); done.click(); s.get_by_text('ne', exact=False).filter(has_text='dastkhat kiye').first.wait_for(); s.wait_for_timeout(800); shot(s, 'a3-signed'); pdf(s, 'a3-signed'); assert not s.get_by_text('Tax number').count(), 'no tax question while that switch is off'; print('OK: the shop signed')
    # its papers, then the owner
    a = page(); a.goto(W + '/admin/login', wait_until='networkidle'); a.get_by_label('Email').fill(os.environ['ADMIN_EMAIL']); a.locator('input[type=password]').fill(os.environ['ADMIN_PASSWORD']); a.locator('form button[type=submit], form .btn').last.click()
    a.locator('input.otp').wait_for(); a.wait_for_timeout(500); a.locator('input.otp').fill(code()); a.get_by_role('button', name='Admin kholein').click(); a.wait_for_url(W + '/admin')
    up = lambda f: json.load(urllib.request.urlopen(urllib.request.Request(A + f'/media/upload?purpose=seller_document&sellerId={sid}', data=open(f, 'rb').read(), method='POST', headers={'content-type': 'application/octet-stream', 'authorization': 'Bearer ' + tok})))['key']
    for d, f in (('cnic_front', PIC), ('cnic_front', PIC.replace('icon-512', 'icon-192')), ('cnic_back', PIC.replace('icon-512', 'apple-touch-icon'))): call('POST', f'/seller/{sid}/documents', {'docType': d, 'storageKey': up(f)}, tok)
    a.goto(W + '/admin/sellers', wait_until='networkidle'); a.locator('tr', has_text='Agreement Shop ' + T).get_by_role('button', name='Open').click(); a.wait_for_timeout(900)

    for _ in range(2): a.get_by_role('button', name='Accept', exact=True).first.click(); a.wait_for_timeout(900)
    a.get_by_role('button', name='Manzoor karein').click(); a.wait_for_timeout(1200); a.locator('select').first.select_option('approved'); a.wait_for_timeout(900); a.locator('tr', has_text='Agreement Shop ' + T).get_by_role('button', name='Open').click(); a.wait_for_timeout(900)
    a.on('dialog', lambda d: d.accept()); a.get_by_role('switch', name='Asli dukaan ka nishan').click(); a.wait_for_timeout(900); assert a.get_by_role('switch', name='Asli dukaan ka nishan').get_attribute('aria-checked') == 'true'; a.locator('.agr').scroll_into_view_if_needed(); shot(a, 'b1-admin-shop'); pdf(a, 'b1-admin'); print('OK: approved with a signature, badge given')
    # amounts first, then the switch
    a.goto(W + '/admin/offers', wait_until='networkidle'); a.wait_for_timeout(700); sw = a.locator('.sw', has_text='').get_by_role('switch', name='Coins', exact=True)
    was = sw.get_attribute('aria-checked') == 'true'
    if not was:
        shot(a, 'b2-offers')
        for lab, v in (('Har Rs 100 par kitne coins', '1'), ('Aik coin kitne rupay ka', '1'), ('Order ka zyada se zyada kitna hissa', '10')):
            i = a.get_by_label(lab, exact=False).first; i.fill(v); i.press('Enter'); a.wait_for_timeout(900)
        if a.get_by_role('dialog').count():
            a.get_by_placeholder('Password').fill(os.environ['ADMIN_PASSWORD']); a.get_by_placeholder('Authenticator code').fill(code()); a.get_by_role('button', name='Tasdeeq karein').click(); a.wait_for_timeout(1500)
        sw.click(); a.wait_for_timeout(1200)
    assert sw.get_attribute('aria-checked') == 'true', 'coins did not switch on'; shot(a, 'b3-offers-on'); print('OK: coins on after the amounts')
    # the shop: deal and rate
    dt = call('POST', '/auth/login', {'identifier': '03000000011', 'password': 'Ci-Demo-Only-2026'})['accessToken']; d = page(dt); d.goto(W + '/seller?tab=offers', wait_until='networkidle'); d.wait_for_timeout(600); shot(d, 'c1-shop-offers')
    d.get_by_role('button', name='+ Nayi deal').click(); d.get_by_label('Sab ki qeemat (Rs)').fill('450'); 
    for n in ('Sugar 1 kg', 'Mineral Water 1.5 litre', 'Daal Masoor 1 kg'): d.locator('.picklist label', has_text=n).click()
    shot(d, 'c2-new-deal'); d.get_by_role('button', name='Deal chalayein').click(); d.get_by_text('Koi bhi 3, Rs 450').first.wait_for(); print('OK: deal made')
    # the customer
    ct = call('POST', '/auth/login', {'identifier': '03000000001', 'password': 'Ci-Demo-Only-2026'})['accessToken']; c = page(ct); c.goto(W + '/store/demo-mobile-zone', wait_until='networkidle'); c.wait_for_timeout(700)
    f = c.get_by_role('button', name='Follow', exact=True)
    if f.count(): f.click(); c.get_by_role('button', name='Following').wait_for()
    for _ in range(3):
        g = c.get_by_role('button', name='Collect')
        if not g.count(): break
        g.first.click(); c.wait_for_timeout(700)
    shot(c, 'd1-store'); print('OK: followed, coupons collected')
    areas = call('GET', '/cities/khairpur-tamewali/areas')['areas']; c.evaluate("a => { localStorage.setItem('zb_area', JSON.stringify(a)); }", areas[0])
    c.goto(W + '/p/wireless-earbuds-345725' if not os.environ.get('ITEM') else W + '/p/' + os.environ['ITEM'], wait_until='networkidle'); c.wait_for_timeout(700)
    sel = c.locator('.dl-area select')
    if sel.count(): sel.select_option(index=1); c.wait_for_timeout(900)
    c.get_by_role('button', name='Add to cart').click(); c.goto(W + '/cart', wait_until='networkidle'); c.wait_for_timeout(2500); c.locator('.bill').scroll_into_view_if_needed(); shot(c, 'd2-cart', True)
    bill = c.locator('.bill').inner_text(); print(bill.replace('\n', ' | ')); assert 'Coupon' in bill, 'no coupon taken off'
    c.get_by_role('button', name='Place order', exact=False).click(); c.wait_for_url('**/orders/**'); c.wait_for_timeout(900); shot(c, 'd3-order'); print('OK: ordered')
    b.close(); assert not errs, errs
print('OFFERS FLOW PASSED')
