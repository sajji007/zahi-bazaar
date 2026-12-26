"""Staff in a real browser: the owner finds a person, gives a job, the person logs in at the admin door and sees only that job, then the job is taken back.
Local test copy only; ADMIN_* variables and SHOTS as in offers-flow.py."""
import json, os, time, urllib.request, hmac, hashlib, base64, struct
from playwright.sync_api import sync_playwright
W = 'http://127.0.0.1:3000'; A = 'http://127.0.0.1:8787/v1'; T = str(int(time.time()))[-7:]; OUT = os.environ.get('SHOTS', '/tmp')
KEY = open(os.environ['ADMIN_TOTP_FILE']).read().strip(); used = ['']
def code():
    def now(): d = hmac.new(base64.b32decode(KEY + '=' * (-len(KEY) % 8)), struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = d[-1] & 15; return str((struct.unpack('>I', d[o:o + 4])[0] & 0x7fffffff) % 10 ** 6).zfill(6)
    while now() == used[0]: time.sleep(1)
    used[0] = now(); return used[0]
def code_of(k):
    d = hmac.new(base64.b32decode(k + '=' * (-len(k) % 8)), struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = d[-1] & 15; return str((struct.unpack('>I', d[o:o + 4])[0] & 0x7fffffff) % 10 ** 6).zfill(6)
PW = 'Staff-Test-2026'
r = urllib.request.Request(A + '/auth/register', json.dumps({'fullName': 'Bilal Ahmad', 'phone': '0303' + T, 'password': PW, 'acceptTerms': True}).encode(), {'content-type': 'application/json'}); urllib.request.urlopen(r)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome')); errs = []
    def page():
        g = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1.5, is_mobile=True, has_touch=True).new_page(); g.set_default_timeout(15000); g.on('pageerror', lambda e: errs.append(str(e)[:200])); g.on('dialog', lambda d: d.accept()); return g
    def shot(g, n): g.wait_for_timeout(500); g.screenshot(path=f'{OUT}/{n}.jpg', type='jpeg', quality=84); w = g.evaluate('document.documentElement.scrollWidth'); assert w <= 391, (n, w)
    def enter(g, who, pw): g.goto(W + '/admin/login', wait_until='networkidle'); g.get_by_label('Email').fill(who); g.locator('input[type=password]').fill(pw); g.get_by_role('button', name='Aage').click()
    a = page(); enter(a, os.environ['ADMIN_EMAIL'], os.environ['ADMIN_PASSWORD']); a.locator('input.otp').wait_for(); a.wait_for_timeout(500); a.locator('input.otp').fill(code()); a.get_by_role('button', name='Admin kholein').click(); a.wait_for_url(W + '/admin')
    a.goto(W + '/admin/roles', wait_until='networkidle'); a.get_by_label('Staff ka naam').fill('Rashid Ali'); a.get_by_label('Staff ka mobile number').fill('0307' + T); a.get_by_role('button', name='Khud bana do').click(); pw = a.get_by_label('Password', exact=True).input_value(); a.get_by_role('radio', name='Daftar ka staff').click(); shot(a, 's0-new')
    a.get_by_role('button', name='Account banayein').last.click(); a.get_by_text('ka login tayyar hai').wait_for(); assert pw in a.locator('.alert.ok').first.inner_text(); a.evaluate("document.querySelector('.readylogin').scrollIntoView({block:'center'})"); shot(a, 's0-ready')
    n = page(); enter(n, '0307' + T, pw); n.locator('img.qr').wait_for(); shot(n, 's0-qr'); key = n.locator('code').inner_text(); n.locator('input.otp').fill(code_of(key)); n.get_by_role('button', name='Admin kholein').click(); n.wait_for_url(W + '/admin'); n.get_by_text('Aap ka kaam').wait_for(); shot(n, 's0-in'); print('OK: account made by the owner, own authenticator')
    a.get_by_role('button', name='Account pehle se hai').click(); a.get_by_label('Mobile number ya email').fill('0303' + T); a.get_by_role('button', name='Dhoondein').click(); a.get_by_role('radio', name='Shikayat aur madad').click(); shot(a, 's1-add')
    a.get_by_role('button', name='Staff mein shamil karein').click(); a.get_by_text('ab staff mein hai').wait_for(); one = a.locator('.staffone', has_text='+92303' + T); one.scroll_into_view_if_needed(); shot(a, 's2-list'); print('OK: added')
    s = page(); enter(s, '0303' + T, PW); s.wait_for_url(W + '/admin'); s.get_by_text('Aap ka kaam').wait_for(); shot(s, 's3-staff-home')
    assert not s.locator('nav.blocks a', has_text='Commission').count() and s.locator('nav.blocks a', has_text='Orders').count(); s.goto(W + '/admin/orders', wait_until='networkidle'); assert not s.get_by_text('Yeh safha aap ke liye nahi').count()
    s.goto(W + '/admin/finance', wait_until='networkidle'); s.get_by_text('Yeh safha aap ke liye nahi').wait_for(); shot(s, 's4-refused'); print('OK: sees only the own job')
    one.get_by_role('button', name='Ijazatein badlein').click(); assert one.get_by_label('Orders dekhna').is_checked() and not one.get_by_label('Report dekhna').is_checked(); one.get_by_label('Report dekhna').check(); one.get_by_label('Dukaanein dekhna').uncheck(); one.evaluate("e=>e.scrollIntoView()"); a.evaluate("scrollBy(0,-90)"); shot(a, 's6-ticks')
    one.get_by_role('button', name='Mehfooz karein').click(); a.get_by_text('ki ijazatein badal gayin').wait_for(); enter(s, '0303' + T, PW); s.wait_for_url(W + '/admin'); s.locator('nav.blocks a', has_text='Report').wait_for(); assert not s.locator('nav.blocks a', has_text='Sellers').count(); shot(s, 's7-after-ticks'); print('OK: ticks changed for one person')
    a.get_by_role('button', name='Naya kaam').click(); a.get_by_label('Kaam ka naam').fill('Order wala ' + T); a.get_by_label('Orders dekhna').check(); a.get_by_label('Rider aur courier lagana').check(); a.get_by_label('Kaam ka naam').scroll_into_view_if_needed(); shot(a, 's5-own-job'); a.get_by_role('button', name='Mehfooz karein').click(); a.get_by_text('Kaam mehfooz ho gaya').wait_for()
    a.locator('.addr', has_text='Order wala ' + T).get_by_role('button', name='Badlein').click(); assert a.get_by_label('Orders dekhna').is_checked(); a.get_by_role('button', name='Yeh kaam khatam karein').click(); a.get_by_text('Kaam khatam', exact=True).wait_for(); print('OK: own job made and ended')
    one.get_by_role('button', name='Kaam wapas lein').click(); a.get_by_text('Kaam wapas le liya').wait_for(); s.goto(W + '/admin/orders'); s.wait_for_url('**/admin/login**'); print('OK: job taken back, logged out at once')
    b.close(); assert not errs, errs
print('STAFF FLOW PASSED')
