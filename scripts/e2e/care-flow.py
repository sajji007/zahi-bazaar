# Reviews, help, balance sheet, compare, "tell me when it is back", correcting an address: with the real buttons on a local test database (demo data).
#   DATABASE_URL, DEMO_PASSWORD, OUT, CHROME   (local test values only)
import base64, hashlib, hmac, json, os, re, struct, subprocess, time, urllib.request, uuid
from playwright.sync_api import sync_playwright
A = os.environ.get('API', 'http://127.0.0.1:8787') + '/v1'; W = os.environ.get('WEB', 'http://127.0.0.1:3000'); OUT = os.environ.get('OUT', '/tmp/care'); os.makedirs(OUT, exist_ok=True); PW = os.environ['DEMO_PASSWORD']
def sql(q): return subprocess.run(['psql', os.environ['DATABASE_URL'], '-qtAc', q], check=True, capture_output=True, text=True).stdout.strip()
def api(m, p, b=None, t=None, **h):
    r = urllib.request.Request(A + p, method=m, data=json.dumps(b).encode() if b is not None else None, headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + t} if t else {}), **h})
    try: return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e: raise SystemExit(f'{m} {p}: {e.code} {e.read().decode()[:300]}')
def totp(s):
    k = base64.b32decode(s + '=' * (-len(s) % 8)); m = hmac.new(k, struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = m[-1] & 15
    return str((struct.unpack('>I', m[o:o + 4])[0] & 0x7fffffff) % 10**6).zfill(6)
login = lambda n: api('POST', '/auth/login', {'identifier': n, 'password': PW})['accessToken']
sql("DELETE FROM user_roles WHERE role_code = 'super_admin' AND user_id = (SELECT id FROM users WHERE phone = '+923000000002'); INSERT INTO user_roles (user_id, role_code) SELECT id, 'super_admin' FROM users WHERE phone = '+923000000002'; UPDATE users SET full_name = 'Zahi Bazaar Admin', mfa_secret_enc = NULL, mfa_enabled = false, mfa_last_step = NULL WHERE phone = '+923000000002'; DELETE FROM rate_limits")
l = login('03000000002'); sec = api('POST', '/auth/mfa/setup', {}, l)['secret']; adm = api('POST', '/auth/mfa/verify', {'code': totp(sec)}, l)['accessToken']; cu = login('03000000001')
sql("DELETE FROM review_reports; DELETE FROM reviews; DELETE FROM ticket_messages; DELETE FROM support_tickets; DELETE FROM fraud_flags WHERE rule = 'shop_failed_often'; DELETE FROM commission_payments WHERE status = 'submitted'; UPDATE feature_flags SET enabled = true WHERE key = 'compare_items'")
# one delivered order with two reviews' worth of history, one failed-delivery warning, one help request, one repeated receipt number
it = sql("SELECT oi.id || ' ' || so.seller_id || ' ' || p.slug || ' ' || u.phone FROM order_items oi JOIN seller_orders so ON so.id = oi.seller_order_id JOIN orders o ON o.id = so.order_id JOIN users u ON u.id = o.customer_id JOIN products p ON p.id = oi.product_id WHERE so.status = 'delivered' AND u.phone = '+923000000001' AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.order_item_id = oi.id) LIMIT 1").split()
own = login(sql(f"SELECT u.phone FROM users u JOIN sellers s ON s.owner_user_id = u.id WHERE s.id = '{it[1]}'"))
rev = api('POST', '/reviews', {'orderItemId': it[0], 'productRating': 2, 'sellerRating': 2, 'body': 'Packet khula hua tha aur baat bhi theek se nahi ki.'}, cu)['id']
api('POST', f'/seller/{it[1]}/reviews/{rev}/respond', {'response': 'Maazrat. Naya packet bhej diya hai.'}, own); api('POST', f'/reviews/{rev}/report', {'reason': 'Yeh hamara gahak nahi tha'}, own)
api('POST', '/support/tickets', {'category': 'refund', 'subject': 'Raqam wapas nahi mili', 'message': 'Do din ho gaye, paise wapas nahi aaye.'}, cu); api('POST', '/support/tickets', {'category': 'other', 'subject': 'Dukaan ka waqt', 'message': 'Dukaan kab khulti hai?'}, cu)
sql(f"INSERT INTO fraud_flags (rule, subject_type, subject_id, severity, detail) VALUES ('shop_failed_often', 'seller', '{it[1]}', 'high', '{{\"failed\": 3}}')")
ref = 'JC' + uuid.uuid4().hex[:8]; sql(f"INSERT INTO commission_payments (seller_id, amount, method, reference) SELECT id, 45000, 'jazzcash', '{ref}' FROM sellers WHERE NOT is_platform_owned ORDER BY created_at LIMIT 2")
slugs = sql("SELECT string_agg(slug, ' ') FROM (SELECT p.slug FROM products p JOIN categories c ON c.id = p.category_id WHERE p.status = 'published' AND c.slug LIKE '%mobile%' OR p.status = 'published' AND p.title_en ILIKE '%phone%' ORDER BY p.created_at LIMIT 2) x").split() or sql("SELECT string_agg(slug, ' ') FROM (SELECT slug FROM products WHERE status = 'published' ORDER BY created_at LIMIT 2) x").split()
gone = sql("SELECT p.slug || ' ' || v.id FROM products p JOIN product_variants v ON v.product_id = p.id WHERE p.status = 'published' AND (SELECT count(*) FROM product_variants x WHERE x.product_id = p.id) = 1 ORDER BY p.created_at DESC LIMIT 1").split(); sql(f"UPDATE inventory SET on_hand = reserved WHERE variant_id = '{gone[1]}'; DELETE FROM stock_alerts")
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
    def page(token, phone=False, lang='en'):
        c = b.new_context(viewport={'width': 390, 'height': 844} if phone else {'width': 1280, 'height': 860}, is_mobile=phone); c.set_default_timeout(12000)
        c.add_init_script(f"{f'sessionStorage.zb_access=`{token}`;' if token else ''}if(!localStorage.zb_city){{localStorage.zb_city='khairpur-tamewali'}};localStorage.zb_locale='{lang}'"); g = c.new_page()
        g.on('pageerror', lambda e: bad.append(f'{g.url}: {e}')); return g
    def shot(g, n, full=True):
        g.wait_for_timeout(350); over = g.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth'); g.screenshot(path=f'{OUT}/{n}.png', full_page=full)
        if over > 1: bad.append(f'{n}: overflow {over}')
    go = lambda g, u: g.goto(W + u, wait_until='networkidle'); btn = lambda g, n, **k: g.get_by_role('button', name=n, **k); tab = lambda g, t: g.get_by_role('tab', name=re.compile('^' + t)).click()
    # ---- customer on a phone
    m = page(cu, True); go(m, f'/p/{it[2]}'); m.get_by_text('Answer of the shop').wait_for(); m.get_by_text('Answer of the shop').scroll_into_view_if_needed(); shot(m, 'raaye-jawab', False)
    for s in slugs: go(m, f'/p/{s}'); btn(m, 'Compare', exact=True).click(); btn(m, 'In your comparison').wait_for()
    m.get_by_role('link', name=re.compile('See comparison')).click(); m.locator('.cmp tbody tr').first.wait_for(); m.wait_for_timeout(500); assert m.locator('.cmp thead img').count() == 2; shot(m, 'moazna')
    go(m, f'/p/{gone[0]}'); btn(m, 'Tell me when it is back').click(); btn(m, 'We will tell you').wait_for(); assert sql('SELECT count(*) FROM stock_alerts') == '1'; shot(m, 'wapas-aaye', False); m.reload(wait_until='networkidle'); btn(m, 'We will tell you').wait_for()
    go(m, '/account'); btn(m, 'Change', exact=True).first.click(); m.get_by_label('House and street').fill('Street 5, near the mosque'); shot(m, 'pata-badlein'); btn(m, 'Save', exact=True).click(); m.get_by_text('Street 5, near the mosque').first.wait_for()
    u = page(cu, True, 'ur'); go(u, '/compare'); u.evaluate(f"localStorage.zb_compare='{json.dumps(slugs)}'"); u.reload(wait_until='networkidle'); u.locator('.cmp tbody tr').first.wait_for(); shot(u, 'moazna-urdu')
    # ---- order tracked without login: no code
    num, ph = sql("SELECT o.order_number || ' ' || (o.address_snapshot->>'phone') FROM orders o JOIN seller_orders so ON so.order_id = o.id WHERE so.status = 'pending' AND so.delivery_method <> 'courier' LIMIT 1").split() if sql("SELECT count(*) FROM seller_orders WHERE status = 'pending' AND delivery_method <> 'courier'") != '0' else (None, None)
    if num: t = page(None, True); go(t, '/track'); t.get_by_label('Order number').fill(num); t.get_by_label('Mobile number used').fill(ph); t.locator('form.narrow button').click(); t.get_by_text('only in your own account').wait_for(); assert t.locator('.codebox').count() == 0; shot(t, 'track-baghair-login')
    # ---- the owner
    g = page(adm); said = lambda t: g.locator('.toast.ok', has_text=t).wait_for()
    go(g, '/admin/reviews'); g.get_by_text('Yeh hamara gahak nahi tha').wait_for(); shot(g, 'admin-raaye'); btn(g, 'Chhupayein').first.click(); g.get_by_label('Wajah').fill('ghalat baat'); btn(g, 'Chhupa dein').click(); said('Raaye chhup gayi'); tab(g, 'Chhupi'); g.get_by_text('Chhupi hai: ghalat baat').wait_for(); btn(g, 'Dobara dikhayein').first.click(); said('phir nazar')
    go(g, '/admin/support'); g.get_by_text('Raqam wapas nahi mili').click(); g.locator('label:has-text("Ahmiyat") select').select_option('urgent'); g.get_by_text('Ahmiyat badal di').wait_for(); btn(g, 'Main dekhta hoon').click(); g.get_by_text('Aap ke zimme').wait_for(); shot(g, 'admin-shikayat'); tab(g, 'Shak'); g.get_by_text('Dukaan baar baar').first.wait_for(); shot(g, 'admin-shak')
    go(g, '/admin/finance'); tab(g, 'Balance'); g.get_by_text('Balance sheet barabar hai').wait_for(); shot(g, 'admin-balance-sheet'); tab(g, 'Commission pay'); g.get_by_text('Yahi transaction number').first.wait_for(); shot(g, 'admin-dohra-number')
    go(g, '/admin/features'); assert not g.get_by_text('Tell me when it is back').count(); sw = g.get_by_role('switch', name='Cheezon ka moazna'); sw.click(); said('moazna: Off'); q = page(cu, True); go(q, f'/p/{slugs[0]}'); q.wait_for_timeout(300); assert btn(q, 'Compare', exact=True).count() == 0; sw.click(); said('moazna: On')
    h = page(adm, True)
    for n, u2, ts in [('raaye', '/admin/reviews', ['Sab']), ('shikayat', '/admin/support', ['Shak']), ('finance', '/admin/finance', ['Balance', 'Commission pay']), ('settings', '/admin/settings', [])]:
        go(h, u2); shot(h, f'phone-{n}')
        for i, t2 in enumerate(ts): tab(h, t2); h.wait_for_load_state('networkidle'); shot(h, f'phone-{n}-{i + 1}')
    b.close()
print('PROBLEMS:' if bad else 'ALL GOOD', *bad, sep='\n')
