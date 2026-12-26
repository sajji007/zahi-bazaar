"""Log in with Google in a real browser, with a stand-in for Google on this machine. The API must run with
GOOGLE_CLIENT_ID=test-app GOOGLE_CLIENT_SECRET=test-secret GOOGLE_AUTH_URL=http://127.0.0.1:8899/auth GOOGLE_TOKEN_URL=http://127.0.0.1:8899/token
and EMAIL_PROVIDER=dev_console (its log: $API_LOG), so that the forgotten password by email is walked through too."""
import base64, hashlib, json, os, re, threading, time, urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
from playwright.sync_api import sync_playwright
W = 'http://127.0.0.1:3000'; A = 'http://127.0.0.1:8787/v1'; T = str(int(time.time()))[-7:]; OUT = os.environ.get('SHOTS', '/tmp')
who = {}; trips = {}
class Google(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        q = {k: v[0] for k, v in parse_qs(urlparse(self.path).query).items()}; assert q['response_type'] == 'code' and q['code_challenge_method'] == 'S256' and q['scope'] == 'openid email profile' and q['client_id'] == 'test-app', q
        code = 'c' + str(time.time_ns()); trips[code] = q; self.send_response(302); self.send_header('location', f"{q['redirect_uri']}?code={code}&state={q['state']}"); self.end_headers()
    def do_POST(self):
        b = {k: v[0] for k, v in parse_qs(self.rfile.read(int(self.headers['content-length'])).decode()).items()}; q = trips.pop(b['code'])
        good = base64.urlsafe_b64encode(hashlib.sha256(b['code_verifier'].encode()).digest()).decode().rstrip('=') == q['code_challenge'] and b['redirect_uri'] == q['redirect_uri'] and b['client_secret'] == 'test-secret'
        c = {'iss': 'https://accounts.google.com', 'aud': 'test-app', 'exp': time.time() + 600, 'nonce': q['nonce'], 'email_verified': True, **who}
        self.send_response(200 if good else 400); self.end_headers(); self.wfile.write(json.dumps({'id_token': 'x.' + base64.urlsafe_b64encode(json.dumps(c).encode()).decode().rstrip('=') + '.x'}).encode())
threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', 8899), Google).serve_forever, daemon=True).start()
def call(p, b): return json.load(urllib.request.urlopen(urllib.request.Request(A + p, json.dumps(b).encode(), {'content-type': 'application/json'})))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome')); errs = []
    def page(lang='en', ua=None):
        c = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1.5, is_mobile=True, has_touch=True, **({'user_agent': ua} if ua else {})); c.add_init_script(f"localStorage.setItem('zb_locale','{lang}');localStorage.setItem('zb_theme','light');localStorage.setItem('zb_city','khairpur-tamewali')")
        g = c.new_page(); g.set_default_timeout(15000); g.on('pageerror', lambda e: errs.append(str(e)[:200])); g.on('console', lambda m: errs.append(m.text[:200]) if 'Content Security' in m.text else None); return g
    def shot(g, n): g.wait_for_timeout(500); g.screenshot(path=f'{OUT}/{n}.jpg', type='jpeg', quality=84); w = g.evaluate('document.documentElement.scrollWidth'); assert w <= 391, (n, w)
    who.update(sub='sub-' + T, email=f'sana{T}@gmail.com', name='Sana Bibi')
    g = page(); g.goto(W + '/login?next=/account', wait_until='networkidle'); btn = g.get_by_role('button', name='Continue with Google'); btn.wait_for(); shot(g, 'g1-login'); btn.click()
    g.get_by_text('Welcome, Sana Bibi').wait_for(); assert g.url == W + '/login/google', g.url; shot(g, 'g2-number'); g.get_by_label('Mobile number').fill('0305' + T); g.get_by_role('button', name='Create account').click(); g.wait_for_url(W + '/account'); g.get_by_text('Sana Bibi').first.wait_for(); shot(g, 'g3-in'); print('OK: new customer')
    g = page('ur'); g.goto(W + '/login', wait_until='networkidle'); shot(g, 'g1u-login'); g.get_by_role('button', name='گوگل سے جاری رکھیں').click(); g.wait_for_url(W + '/'); assert g.evaluate("!!localStorage.getItem('zb_refresh')"); print('OK: in at once the next time')
    call('/auth/register', {'fullName': 'Old Customer', 'email': f'old{T}@gmail.com', 'phone': '0306' + T, 'password': 'Bazaar2026'}); who.update(sub='old-' + T, email=f'old{T}@gmail.com', name='Old Customer')
    g = page(); g.goto(W + '/login', wait_until='networkidle'); g.get_by_role('button', name='Continue with Google').click(); g.get_by_text('You already have an account').wait_for(); shot(g, 'g4-password'); g.locator('input[type=password]').fill('Bazaar2026'); g.get_by_role('button', name='Connect Google and log in').click(); g.wait_for_url(W + '/'); print('OK: joined to the old account')
    g = page(); g.goto(W + '/login/google?code=stolen&state=other', wait_until='networkidle'); g.get_by_text('Not logged in').wait_for(); assert not g.evaluate("localStorage.getItem('zb_refresh')"); print('OK: a return nobody started is refused')
    word = 'w' * 43; ch = base64.urlsafe_b64encode(hashlib.sha256(word.encode()).digest()).decode().rstrip('='); g = page(); to = []
    g.on('request', lambda r: to.append(r.url) if r.url.startswith('zahibazaar:') else None); g.add_init_script(''); 
    with g.expect_response(lambda r: r.url.endswith('/auth/google')) as res: g.goto(W + '/login/google?app=' + ch)
    a = res.value.json(); assert a['step'] == 'app'; g.get_by_role('button', name='Open the Zahi Bazaar app').wait_for(); shot(g, 'g5-to-app'); assert not g.evaluate("localStorage.getItem('zb_refresh')"); assert call('/auth/google/claim', {'code': a['code'], 'secret': word})['refreshToken']; print('OK: the app gets its login')
    g = page(ua='Mozilla/5.0 (Linux; Android 14) ZahiBazaarSellerApp/1.0.0 (c1)'); g.goto(W + '/login', wait_until='networkidle'); assert not g.get_by_role('button', name='Continue with Google').count(); print('OK: not offered where Google refuses it')
    # forgotten password by email
    g = page(); g.goto(W + '/forgot', wait_until='networkidle'); g.get_by_label('Email (or older').fill(f'old{T}@gmail.com'); g.get_by_role('button', name='Send code').click(); g.get_by_text('the code is on its way').wait_for(); shot(g, 'g6-forgot'); time.sleep(.5)
    code = re.findall(r'\[DEV EMAIL\] Zahi Bazaar code: (\d{6})', open(os.environ['API_LOG']).read())[-1]; g.locator('input.otp').fill(code); g.locator('input[type=password]').fill('Naya2027pass'); g.get_by_role('button', name='Save new password').click(); g.get_by_text('New password saved').wait_for(); call('/auth/login', {'identifier': f'old{T}@gmail.com', 'password': 'Naya2027pass'}); print('OK: new password by email')
    b.close(); assert not errs, errs
print('GOOGLE FLOW PASSED')
