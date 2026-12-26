"""The owner's page "Email aur Google" in a real browser with a stand-in for the companies on this machine: a wrong key stays Off with the reason, a right one goes On and sends
the test, a second company takes over. The API must run with MAIL_TEST_URL=http://127.0.0.1:8898 GOOGLE_TOKEN_URL=http://127.0.0.1:8898/google and no EMAIL_PROVIDER."""
import base64, hashlib, hmac, json, os, struct, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
W = 'http://127.0.0.1:3000'; OUT = os.environ.get('SHOTS', '/tmp'); sent = []; KEY = open(os.environ['ADMIN_TOTP_FILE']).read().strip()
class Co(BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_POST(self):
        b = self.rfile.read(int(self.headers['content-length'])).decode(); good = 'good' in str(self.headers.get('authorization')); c, j = 200, {}
        if self.path == '/google': c, j = 400, {'error': 'invalid_grant'}
        elif not good: c, j = 403, {'message': 'The zahi.pk domain is not verified'}
        else: sent.append((self.path, json.loads(b))); j = {'success': True, 'result': {}}
        self.send_response(c); self.end_headers(); self.wfile.write(json.dumps(j).encode())
threading.Thread(target=ThreadingHTTPServer(('127.0.0.1', 8898), Co).serve_forever, daemon=True).start()
def code(): d = hmac.new(base64.b32decode(KEY + '=' * (-len(KEY) % 8)), struct.pack('>Q', int(time.time()) // 30), hashlib.sha1).digest(); o = d[-1] & 15; return str((struct.unpack('>I', d[o:o + 4])[0] & 0x7fffffff) % 10 ** 6).zfill(6)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME', '/usr/bin/google-chrome')); g = b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=1.5, is_mobile=True, has_touch=True).new_page(); g.set_default_timeout(15000); errs = []; g.on('pageerror', lambda e: errs.append(str(e))); g.on('dialog', lambda d: d.accept())
    def shot(n): g.wait_for_timeout(500); g.screenshot(path=f'{OUT}/{n}.jpg', type='jpeg', quality=84); assert g.evaluate('document.documentElement.scrollWidth') <= 391, n
    g.goto(W + '/admin/login', wait_until='networkidle'); g.get_by_label('Email').fill(os.environ['ADMIN_EMAIL']); g.locator('input[type=password]').fill(os.environ['ADMIN_PASSWORD']); g.get_by_role('button', name='Aage').click(); g.locator('input.otp').wait_for(); g.wait_for_timeout(500); g.locator('input.otp').fill(code()); g.get_by_role('button', name='Admin kholein').click(); g.wait_for_url(W + '/admin')
    g.goto(W + '/admin/email', wait_until='networkidle'); shot('m1-page'); box = lambda c: g.locator(f'[data-service={c}]')
    def key(c, k, i=None):
        box(c).get_by_role('button', name='dal').first.click()
        if i: box(c).locator('form input').first.fill(i)
        box(c).locator('input[type=password]').fill(k)
    key('resend', 're_wrong_key'); box('resend').evaluate('e=>e.scrollIntoView()'); g.evaluate('scrollBy(0,-76)'); shot('m2-key'); box('resend').get_by_role('button', name='Key mehfooz karein').click(); g.get_by_text('Resend: key mehfooz').wait_for()
    box('resend').get_by_role('switch').click(); g.get_by_text('not verified').wait_for(); assert box('resend').get_by_role('switch').get_attribute('aria-checked') == 'false'; print('OK: a key that does not work stays Off')
    key('resend', 're_good_key'); box('resend').get_by_role('button', name='Key mehfooz karein').click(); g.wait_for_timeout(600); box('resend').get_by_role('switch').click(); g.get_by_text('Email ab').wait_for(); g.evaluate('scrollTo(0,0)'); shot('m3-on'); assert sent[-1][0] == '/resend'; assert box('resend').get_by_text('Aaj: 1 gayi').count() and box('resend').get_by_text('99 baqi').count(); print('OK: Resend on, test sent and counted')
    key('cloudflare', 'cf-good-token', 'a' * 32); box('cloudflare').get_by_role('button', name='Key mehfooz karein').click(); g.wait_for_timeout(600); box('cloudflare').get_by_role('switch').click(); g.locator('.alert.ok b', has_text='Cloudflare').wait_for(); assert box('resend').get_by_role('switch').get_attribute('aria-checked') == 'false' and sent[-1][0] == '/cloudflare'; box('cloudflare').evaluate('e=>e.scrollIntoView()'); g.evaluate('scrollBy(0,-420)'); shot('m4-changed'); print('OK: Cloudflare takes over, Resend goes Off')
    import subprocess; subprocess.run(['psql', os.environ['DATABASE_URL'], '-qc', "UPDATE outside_usage SET sent = 84 WHERE code = 'resend'; INSERT INTO outside_usage SELECT 'resend', d::date, 70, 0 FROM generate_series((now() AT TIME ZONE 'Asia/Karachi')::date - 12, (now() AT TIME ZONE 'Asia/Karachi')::date - 1, interval '1 day') d ON CONFLICT DO NOTHING"], check=True)
    g.reload(wait_until='networkidle'); box('resend').get_by_text('16 baqi').wait_for(); box('resend').evaluate('e=>e.scrollIntoView()'); g.evaluate('scrollBy(0,-76)'); shot('m6-count'); print('OK: what is left is shown')
    key('google', 'GOCSPX-secret', '12-ab.apps.googleusercontent.com'); box('google').evaluate('e=>e.scrollIntoView()'); g.evaluate('scrollBy(0,-76)'); shot('m5-google'); box('google').get_by_role('button', name='Key mehfooz karein').click(); g.wait_for_timeout(600); box('google').get_by_role('switch').click(); g.get_by_text('Google se login: On').wait_for(); print('OK: Google on')
    g.context.clear_cookies(); c = b.new_page(); c.goto(W + '/login', wait_until='networkidle'); c.get_by_role('button', name='Continue with Google').wait_for(); print('OK: the button is there')
    b.close(); assert not errs, errs
print('EMAIL FLOW PASSED')
