"""A customer blocks a shop in the chat on the website, the shop sees it, the block is lifted. Local test copy with demo data only.
Usage: DEMO_PASSWORD=... OUT=/tmp/shots CHROME=... python3 scripts/e2e/block-flow.py"""
import json, os, random, urllib.request
from playwright.sync_api import sync_playwright
W, A, OUT = 'http://127.0.0.1:3000', 'http://127.0.0.1:8787/v1', os.environ.get('OUT', '/tmp')
phone, PW = f'0356{random.randint(1000000, 9999999)}', 'Naya#Gahak2026'
r = urllib.request.Request(A + '/auth/register', json.dumps({'fullName': 'Test Customer', 'phone': phone, 'email': phone + '@example.com', 'password': PW}).encode(), {'content-type': 'application/json'}); urllib.request.urlopen(r)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME')); errs = []
    def person(who, pw, to, lang='en'):
        c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, is_mobile=True); c.add_init_script(f"localStorage.zb_locale='{lang}'")
        g = c.new_page(); g.set_default_timeout(15000); g.on('pageerror', lambda e: errs.append(str(e)[:200])); g.on('dialog', lambda d: (said.append(d.message), d.accept()))
        g.goto(W + '/login?next=' + to, wait_until='networkidle'); g.locator('main input').first.fill(who); g.locator('main input[type=password]').fill(pw); g.get_by_role('button', name='Log in').or_(g.get_by_role('button', name='لاگ ان')).last.click(); g.wait_for_url('**' + to.split('?')[0] + '**'); return g
    said = []
    def shot(g, n): g.wait_for_timeout(500); g.screenshot(path=f'{OUT}/{n}.png'); w = g.evaluate('document.documentElement.scrollWidth'); assert w <= 391, (n, w)
    c = person(phone, PW, '/chat?shop=demo-kiryana-store'); c.get_by_role('button', name='Is this available?').click(); c.locator('.bub.me').first.wait_for(); shot(c, 'b1-chat')
    c.get_by_role('button', name='Block', exact=True).click(); c.get_by_text('You blocked this shop').wait_for(); assert 'Block this shop?' in said[0] and not c.locator('.chatroom form').count(); shot(c, 'b2-blocked')
    s = person('03000000011', os.environ['DEMO_PASSWORD'], '/seller?tab=chat'); s.locator('.chatlist .mrow', has_text='Test Customer').first.click(); s.get_by_text('The customer has closed this conversation').wait_for(); assert not s.locator('.chatroom form').count(); shot(s, 'b3-shop')
    c.get_by_role('button', name='Unblock').click(); c.locator('.chatroom form').wait_for(); s.locator('.chatroom form').wait_for(); assert len(said) == 1
    b.close(); assert not errs, errs
print('BLOCK FLOW PASSED')
