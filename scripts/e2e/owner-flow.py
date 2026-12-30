# The owner's own controls, used with the real buttons in a real browser on a local test database (demo data):
# accounts for commission, rates from a later day, free days, rider pay, costs, corrections, sizes; and every page on a phone without overflow.
#   DATABASE_URL, DEMO_PASSWORD, OUT, CHROME   (local test values only)
import base64, hashlib, hmac, json, os, re, struct, subprocess, time, urllib.request
from playwright.sync_api import sync_playwright
A = os.environ.get('API', 'http://127.0.0.1:8787') + '/v1'; W = os.environ.get('WEB', 'http://127.0.0.1:3000'); OUT = os.environ.get('OUT', '/tmp/owner'); os.makedirs(OUT, exist_ok=True); PW = os.environ['DEMO_PASSWORD']
def sql(q): return subprocess.run(['psql', os.environ['DATABASE_URL'], '-qtAc', q], check=True, capture_output=True, text=True).stdout.strip()
def api(m, p, b=None, t=None):
    r = urllib.request.Request(A + p, method=m, data=json.dumps(b).encode() if b is not None else None, headers={'content-type': 'application/json', **({'authorization': 'Bearer ' + t} if t else {})})
    try: return json.load(urllib.request.urlopen(r))
    except urllib.error.HTTPError as e: raise SystemExit(f'{m} {p}: {e.code} {e.read().decode()[:300]}')
def totp(s):
    k = base64.b32decode(s + '=' * (-len(s) % 8)); m = hmac.new(k, struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = m[-1] & 15
    return str((struct.unpack('>I', m[o:o + 4])[0] & 0x7fffffff) % 10**6).zfill(6)
login = lambda n: api('POST', '/auth/login', {'identifier': n, 'password': PW})['accessToken']
sql("DELETE FROM user_roles WHERE role_code = 'super_admin' AND user_id = (SELECT id FROM users WHERE phone = '+923000000002')"); sql("INSERT INTO user_roles (user_id, role_code) SELECT id, 'super_admin' FROM users WHERE phone = '+923000000002'"); sql("UPDATE users SET full_name = 'Zahi Bazaar Admin', mfa_secret_enc = NULL WHERE phone = '+923000000002'") if 'mfa_secret_enc' in sql("SELECT string_agg(column_name, ',') FROM information_schema.columns WHERE table_name = 'users'") else None
l = login('03000000002'); sec = api('POST', '/auth/mfa/setup', {}, l)['secret']; adm = api('POST', '/auth/mfa/verify', {'code': totp(sec)}, l)['accessToken']
rid = sql("SELECT id FROM users WHERE phone = '+923000000001'"); city = sql("SELECT id FROM cities WHERE slug = 'khairpur-tamewali'")
if not sql(f"SELECT 1 FROM riders WHERE user_id = '{rid}'"):
    r = api('POST', '/admin/riders', {'userId': rid, 'cityId': city, 'vehicle': 'Motorcycle'}, adm)['id']
    a = lambda n: sql(f"SELECT id FROM financial_accounts WHERE code = '{n}'")
    sql(f"INSERT INTO financial_accounts (code, name, type, owner_type, owner_id) VALUES ('rider:{r}:pay_payable', 'Pay owed to rider', 'liability', 'rider', '{r}')")
    sql(f"WITH t AS (INSERT INTO ledger_transactions (kind) VALUES ('rider_pay') RETURNING id), x AS (INSERT INTO ledger_entries (txn_id, account_id, debit) SELECT id, '{a('platform:delivery_expense')}', 70000 FROM t) INSERT INTO ledger_entries (txn_id, account_id, credit) SELECT id, (SELECT id FROM financial_accounts WHERE code = 'rider:{r}:pay_payable'), 70000 FROM t") if False else subprocess.run(['psql', os.environ['DATABASE_URL'], '-q', '-v', 'ON_ERROR_STOP=1'], input=f"BEGIN; INSERT INTO ledger_transactions (id, kind) VALUES ('00000000-0000-4000-8000-00000000aa01', 'rider_pay'); INSERT INTO ledger_entries (txn_id, account_id, debit) SELECT '00000000-0000-4000-8000-00000000aa01', id, 70000 FROM financial_accounts WHERE code = 'platform:delivery_expense'; INSERT INTO ledger_entries (txn_id, account_id, credit) SELECT '00000000-0000-4000-8000-00000000aa01', id, 70000 FROM financial_accounts WHERE code = 'rider:{r}:pay_payable'; COMMIT;", text=True, check=True)
bad = []
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
    def page(token, phone=False):
        c = b.new_context(viewport={'width': 390, 'height': 844} if phone else {'width': 1280, 'height': 860}, is_mobile=phone, accept_downloads=True); c.set_default_timeout(12000)
        c.add_init_script(f"sessionStorage.zb_access='{token}';if(!localStorage.zb_city){{localStorage.zb_city='khairpur-tamewali'}};localStorage.zb_locale='en'"); g = c.new_page()
        g.on('pageerror', lambda e: bad.append(f'{g.url}: {e}')); return g
    def shot(g, n, full=True):
        g.wait_for_timeout(350); over = g.evaluate('document.documentElement.scrollWidth-document.documentElement.clientWidth'); g.screenshot(path=f'{OUT}/{n}.png', full_page=full)
        if over > 1: bad.append(f'{n}: overflow {over}')
    g = page(adm); go = lambda u, q=None: (q or g).goto(W + u, wait_until='networkidle'); btn = lambda n, q=None, **k: (q or g).get_by_role('button', name=n, **k); tab = lambda t, q=None: (q or g).get_by_role('tab', name=re.compile('^' + t)).click()
    said = lambda t: g.locator('.toast.ok', has_text=t).wait_for()
    # ---- accounts for commission
    go('/admin/finance'); tab('Commission kahan'); btn('+ Naya account').click(); g.get_by_label('Account kis naam par hai').fill('Test Naam'); g.get_by_label('Mobile account number').fill('0300 0000000'); btn('Save karein').first.click(); said('Account mehfooz')
    btn('+ Naya account').click(); g.get_by_label('Kahan', exact=True).select_option('bank_transfer'); g.get_by_label('Bank ka naam').fill('Test Bank'); g.get_by_label('Account kis naam par hai').fill('Test Naam'); g.get_by_label('Account number ya IBAN').fill('PK00TEST0000000000000000'); btn('Save karein').first.click(); g.get_by_text('Test Bank').first.wait_for(); shot(g, 'finance-account')
    # ---- costs and profit
    tab('Kharcha'); btn('+ Kharcha likhein').click(); g.get_by_label('Kis cheez ka').fill('Ads'); g.get_by_label('Rs', exact=True).fill('500'); btn('Save karein').first.click(); said('Kharcha likh liya'); g.locator('.card', has_text='Ads').get_by_role('button', name='Badlein').click(); g.get_by_label('Rs', exact=True).fill('450'); btn('Save karein').first.click(); g.get_by_text('Rs 450').first.wait_for(); shot(g, 'finance-munafa')
    # ---- rider pay
    tab('Rider ki ujrat'); btn('Is ka rate').first.click(); g.get_by_label('Fi delivery Rs (khali = aam)').fill('120'); btn('Save karein').first.click(); said('rate mehfooz'); btn('Ujrat di').first.click(); g.get_by_label('Kitne diye (Rs)').fill('300'); g.get_by_label('Kaise ya reference').fill('cash'); btn('Likh dein').click(); said('ujrat de di'); g.get_by_text('Rs 400 dena hai').wait_for(); shot(g, 'finance-rider')
    # ---- commission: two rates from a later day, then one now
    go('/admin/commission'); boxes = g.locator('table input'); boxes.nth(0).fill('3'); boxes.nth(1).fill('4'); g.get_by_text('2 tabdeeli').wait_for(); shot(g, 'commission-save', False); btn('Sab save karein').click(); said('se lagega'); g.get_by_text('Aane wale rate').wait_for(); shot(g, 'commission-aane-wale')
    btn('Rok dein').first.click(); said('Naya rate rok diya'); g.get_by_label('Aam commission %').fill('2'); g.get_by_label('Kab se').select_option('now'); btn('Sab save karein').click(); said('Naye orders par'); tab('Kamai'); g.get_by_text('Raste mein').wait_for(); shot(g, 'commission-kamai'); tab('Pehle'); g.get_by_text('chal raha hai').first.wait_for(); shot(g, 'commission-history')
    tab('Dukaan'); g.get_by_text('Commission ke muft din').first.click(); btn('Muft karein').first.click(); said('Commission muft'); shot(g, 'commission-dukaan')
    # ---- a shop: found by name, corrected, own limit
    go('/admin/sellers'); g.get_by_label('Dukaan talash karein').fill('mobile'); btn('Dhoondein').click(); g.get_by_role('button', name='Open').first.click(); g.get_by_text('Dukaan ki maloomat theek').click(); g.get_by_label('Pata', exact=True).fill('Main Bazaar, near Eidgah'); g.get_by_label('Wajah (dukaandar parhega)').fill('pata theek kiya'); g.wait_for_timeout(200); shot(g, 'dukaan-theek'); btn('Save karein').first.click(); said('Theek kar diya')
    g.get_by_text('Commission ki had aur din').click(); g.get_by_label('Itni commission tak udhaar (Rs)').fill('5000'); btn('Save karein').last.click(); said('had lag gayi')
    # ---- an item corrected and taken back
    go('/admin/catalogue'); btn('Theek karein').first.click(); d = g.get_by_role('dialog', name='Saman theek karein'); old = d.get_by_label('Naam (English)').input_value(); d.get_by_label('Naam (English)').fill(old + ' (theek)'); d.get_by_label('Wajah').fill('naam theek kiya'); btn('Save karein', d).click(); d.get_by_text('Pehle jaisa karein').wait_for(); shot(g, 'saman-theek', False); btn('Pehle jaisa karein', d).click(); d.get_by_text('wapas kar di').wait_for(); assert d.get_by_label('Naam (English)').input_value() == old
    # ---- the switches on the page itself
    go('/admin/catalogue'); g.get_by_text('Is page ke On/Off').click(); s = g.get_by_role('switch', name='Saman ki tasveer zaroori'); s.click(); said('tasveer zaroori: On'); shot(g, 'saman-switch')
    go('/admin/backups'); g.get_by_text('Is page ke On/Off').click(); shot(g, 'backup'); go('/admin/features'); g.get_by_text('Commission aur hisab').first.wait_for(); shot(g, 'on-off')
    # ---- the shop: accounts and sizes
    own = login('03000000012'); m = page(own, True); sid = api('GET', '/seller/mine', t=own)['sellers'][0]['id']; code = f'seller:{sid}:commission_receivable'
    sql(f"INSERT INTO financial_accounts (code, name, type, owner_type, owner_id) VALUES ('{code}', 'Commission receivable from seller', 'asset', 'seller', '{sid}') ON CONFLICT DO NOTHING")
    subprocess.run(['psql', os.environ['DATABASE_URL'], '-q', '-v', 'ON_ERROR_STOP=1'], input=f"BEGIN; INSERT INTO ledger_transactions (id, kind) VALUES (gen_random_uuid(), 'commission_due'); INSERT INTO ledger_entries (txn_id, account_id, debit) SELECT (SELECT id FROM ledger_transactions WHERE kind='commission_due' ORDER BY posted_at DESC LIMIT 1), id, 30000 FROM financial_accounts WHERE code='{code}'; INSERT INTO ledger_entries (txn_id, account_id, credit) SELECT (SELECT id FROM ledger_transactions WHERE kind='commission_due' ORDER BY posted_at DESC LIMIT 1), id, 30000 FROM financial_accounts WHERE code='platform:commission_revenue'; COMMIT;", text=True, check=True)
    go('/seller?tab=money', m); m.wait_for_timeout(500)
    if not m.get_by_text('Commission jama karayein').count(): m.screenshot(path=f'{OUT}/x-seller.png'); bad.append('seller money tab not found: ' + m.url)
    else: m.get_by_text('Test Bank').first.wait_for(); shot(m, 'dukaandar-commission')
    go('/seller?tab=products', m); btn('+ Naya saman dalein', m).click(); m.get_by_label('Naam', exact=True).fill('Kameez test'); m.get_by_label('Kis qism ka saman').select_option(index=1); m.get_by_label('Qeemat (Rs)').fill('900'); btn('+ Is ke size ya rang hain', m).click(); btn('+ Aur size ya rang', m).click(); m.locator('#np-z0size').fill('M'); m.locator('#np-z0stock').fill('5'); m.locator('#np-z1size').fill('L'); m.locator('#np-z1price').fill('950'); m.locator('#np-z1stock').fill('3'); shot(m, 'dukaandar-size'); btn('Sirf save karein, live baad mein', m).click(); m.get_by_text('Saman mehfooz').wait_for()
    assert sql("SELECT string_agg(v.options->>'Size' || ' ' || v.price || ' ' || i.on_hand, ',' ORDER BY v.price) FROM product_variants v JOIN products p ON p.id = v.product_id JOIN inventory i ON i.variant_id = v.id WHERE p.title_en = 'Kameez test'").startswith('M 90000 5,L 95000 3')
    # ---- a phone: nothing sticks out; a place is added, renamed, deleted
    h = page(adm, True); go('/admin/cities', h); btn('Mohalle aur tafseel', h).first.click(); h.get_by_placeholder('Mohalle ka naam (English)').fill('Test Mohala'); btn('Mohalla dalein', h).click(); r = h.locator('.arearow', has_text='Test Mohala')
    btn('Naam badlein', r).click(); h.get_by_label('Naya naam (English)').fill('Test Mohalla'); h.get_by_label('Naya naam (Urdu)').fill('ٹیسٹ محلہ'); shot(h, 'phone-mohalla-naam', False); btn('Save karein', h).click(); r = h.locator('.arearow', has_text='Test Mohalla'); r.wait_for(); shot(h, 'phone-mohalla', False)
    btn('Delete', r).click(); btn('Haan, hata dein', h).click(); r.wait_for(state='detached')
    for n, u, ts in [('finance', '/admin/finance', ['Commission kahan', 'Kharcha', 'Rider ki ujrat']), ('commission', '/admin/commission', ['Dukaan', 'Kamai', 'Pehle']), ('sellers', '/admin/sellers', []), ('catalogue', '/admin/catalogue', []), ('backups', '/admin/backups', [])]:
        go(u, h); shot(h, f'phone-{n}')
        for i, t in enumerate(ts): tab(t, h); h.wait_for_load_state('networkidle'); shot(h, f'phone-{n}-{i + 1}')
    b.close()
print('PROBLEMS:' if bad else 'ALL GOOD', *bad, sep='\n')
