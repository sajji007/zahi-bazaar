# The way people use it: apply as a rider with two photos, the owner approves, the rider starts duty; category and ring switches; "keep me logged in".
# usage: like fit-check.py (local test copy, ADMIN_* variables needed)
import base64, hashlib, hmac, os, struct, time
from playwright.sync_api import sync_playwright
W = 'http://127.0.0.1:3000'; T = str(int(time.time()))[-7:]; PIC = os.path.join(os.path.dirname(__file__), '../../apps/web/public/brand/icon-512.png')
def totp(k): h = hmac.new(base64.b32decode(k + '=' * (-len(k) % 8)), struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = h[-1] & 15; return str((struct.unpack('>I', h[o:o + 4])[0] & 0x7fffffff) % 10**6).zfill(6)
KEY = open(os.environ['ADMIN_TOTP_FILE']).read(); used = ['']
def code():
    while totp(KEY) == used[0]: time.sleep(1)
    used[0] = totp(KEY); return used[0]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
    def phone(ua=None):
        c = b.new_context(viewport={'width': 360, 'height': 760}, is_mobile=True, has_touch=True, **({'user_agent': ua} if ua else {})); c.add_init_script("localStorage.setItem('zb_city','khairpur-tamewali');localStorage.setItem('zb_locale','en')"); return c
    rc = phone('Mozilla/5.0 (Linux; Android 14) Chrome/130 ZahiBazaarRiderApp/1.0.0 (c1)'); r = rc.new_page(); r.set_default_timeout(15000)
    r.goto(W + '/rider', wait_until='networkidle'); r.get_by_role('link', name='Naya account banayein').click(); r.wait_for_url('**/register**'); r.wait_for_timeout(800)
    mail = f'rider{T}@example.com'
    r.get_by_label('Full name').fill('Rider Test ' + T); r.get_by_label('Email').first.fill(mail); r.get_by_label('Mobile number', exact=False).first.fill('0301' + T); r.locator('input[type=password]').first.fill('Rider-Test-2026')
    r.locator('form button[type=submit], form .btn').last.click(); r.wait_for_timeout(2500); later = r.get_by_text('Later', exact=True)
    if later.count(): r.screenshot(path='/tmp/zb/look/f0.png'); later.click()
    r.wait_for_url(W + '/rider'); print('OK: a new account comes back to the rider page')
    r.get_by_label('Kis sheher mein kaam karenge?').select_option(index=1)
    for i, f in ((0, PIC), (1, PIC.replace('icon-512', 'apple-touch-icon'))): r.locator('input[type=file]').nth(i).set_input_files(f); r.wait_for_timeout(1500)
    r.get_by_role('button', name='Darkhwast bhejein').click(); r.wait_for_timeout(1500); r.screenshot(path='/tmp/zb/look/f1.png'); print('rider sees:', r.locator('main').inner_text()[:160].replace('\n', ' | '))
    ac = phone(); a = ac.new_page(); a.set_default_timeout(15000); a.goto(W + '/admin/login', wait_until='networkidle'); a.get_by_label('Email').fill(os.environ['ADMIN_EMAIL']); a.locator('input[type=password]').fill(os.environ['ADMIN_PASSWORD']); a.get_by_role('button', name='Aage').click()
    a.locator('input.otp').wait_for(); a.wait_for_timeout(500); a.locator('input.otp').fill(code()); a.get_by_role('button', name='Admin kholein').click(); a.wait_for_url(W + '/admin')
    a.goto(W + '/admin/people', wait_until='networkidle'); a.wait_for_timeout(800); a.screenshot(path='/tmp/zb/look/f2.png', full_page=True)
    a.get_by_placeholder('Password').first.fill(os.environ['ADMIN_PASSWORD']); a.get_by_placeholder('Authenticator code').first.fill(code()); a.get_by_role('button', name='Tasdeeq karein').click(); a.wait_for_timeout(1500)
    card = a.locator('.addr', has_text='Rider Test ' + T).first; card.get_by_role('button', name='Shanakhti card dekhein').click(); a.locator('.idpics img').nth(1).wait_for(); card.scroll_into_view_if_needed(); a.screenshot(path='/tmp/zb/look/f4.png'); a.once('dialog', lambda d: d.accept()); card.get_by_role('button', name='Manzoor karein').click(); a.wait_for_timeout(1500); print('OK: approved')
    r.reload(wait_until='networkidle'); r.wait_for_timeout(800); r.screenshot(path='/tmp/zb/look/f5.png'); r.get_by_role('switch', name='Duty shuru karein').click(); r.get_by_text('Aap duty par hain', exact=False).first.wait_for(); r.screenshot(path='/tmp/zb/look/f3.png'); print('OK: duty started')
    # category switch: gone for the customer, then back
    v = phone().new_page(); v.set_default_timeout(15000)
    def seen(): v.goto(W + '/categories', wait_until='networkidle'); return v.get_by_text('Drinking Water').count() > 0
    assert seen(); a.goto(W + '/admin/categories', wait_until='networkidle'); a.once('dialog', lambda d: d.accept())
    row = a.locator('.card >> [role=switch], .card >> button.sw, .card >> label.sw'); sw = a.get_by_role('switch').nth(1); sw.click(); a.wait_for_timeout(600)
    for n in ('Haan, band karein', 'Off karein', 'Haan'):
        if a.get_by_role('button', name=n).count(): a.get_by_role('button', name=n).first.click(); a.wait_for_timeout(600); break
    a.wait_for_timeout(800); assert not seen(), 'category still shown'; print('OK: category off hides it'); a.get_by_role('switch').nth(1).click(); a.wait_for_timeout(1200); assert seen(); print('OK: category on shows it again')
    # ring switch stays as set
    a.goto(W + '/admin/ghanti', wait_until='networkidle'); s = a.get_by_role('switch').nth(3); s.click(); a.wait_for_timeout(900); a.reload(wait_until='networkidle'); a.wait_for_timeout(600); assert a.get_by_role('switch').nth(3).get_attribute('aria-checked') == 'false'; a.get_by_role('switch').nth(3).click(); a.wait_for_timeout(700); print('OK: ring switch is remembered')
    # keep me logged in: a fresh window of the same phone with and without the tick
    for tick in (True, False):
        c = phone(); g = c.new_page(); g.set_default_timeout(15000); g.goto(W + '/login', wait_until='networkidle'); g.get_by_label('Email').fill(mail); g.locator('input[type=password]').fill('Rider-Test-2026')
        if not tick: g.locator('input[type=checkbox]').first.uncheck(force=True)
        g.locator('form').get_by_role('button', name='Log in').click(); g.wait_for_timeout(2500); g.close(); g = c.new_page(); g.goto(W + '/account', wait_until='networkidle'); g.wait_for_timeout(2500)
        still = g.get_by_text('Create an account to order').count() == 0 and g.get_by_text('Change name').count() > 0; assert still == tick, f'tick {tick}: logged in {still}'; print(f'OK: tick {tick} -> logged in after closing: {still}'); c.close()
    b.close()
print('JOINT FLOW PASSED')
