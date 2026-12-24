#!/usr/bin/env python3
"""CI only: a tiny pretend Zahi Bazaar for the admin app's test in the emulator. It writes down what the app asks. No real data."""
import http.server, json, sys, os
LOG, KEY = sys.argv[1], 'ab' * 32
PAGE = """<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><title>t</title><body style="font:20px sans-serif;background:#fff;margin:0;padding:16px">
<h2 id=h></h2><p id=p></p><script>
var say=function(w){fetch('/saw?'+encodeURIComponent(w))};h.textContent=location.pathname+location.search;p.textContent=navigator.userAgent.indexOf('ZahiBazaarAdminApp')>0?'IN THE APP':'NOT THE APP';
if(location.pathname.indexOf('/admin')==0&&location.pathname!='/admin/login'&&location.pathname!='/admin/out')window.zbSession={api:'',token:function(){return Promise.resolve('tok')}};
say('open '+location.pathname+location.search);
if(location.pathname=='/admin/file'){var b=new Blob(['a,b'],{type:'text/csv'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download='hisab-test.csv';setTimeout(function(){a.click()},1500)}
if(location.pathname=='/admin/print')setTimeout(function(){ZahiAdmin.print('<h1>Raseed test</h1>')},1500);
if(location.pathname=='/admin/out')setTimeout(function(){ZahiAdmin.loggedOut();location.href='/admin/login'},1500);
</script>"""
class H(http.server.BaseHTTPRequestHandler):
    sent = False
    def log_message(self, *a): pass
    def note(self, t):
        with open(LOG, 'a') as f: f.write(t + '\n')
    def out(self, code, body, kind='application/json'):
        b = body.encode(); self.send_response(code); self.send_header('content-type', kind); self.send_header('content-length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        self.rfile.read(int(self.headers.get('content-length') or 0))
        if self.path == '/v1/device-watch': self.note('KEY GIVEN ' + str(self.headers.get('authorization'))); return self.out(201, json.dumps({'key': KEY}))
        if self.path == '/v1/device-watch/stop': self.note('KEY ENDED ' + str(self.headers.get('x-watch-key') == KEY)); return self.out(200, '{}')
        self.out(404, '{}')
    def do_GET(self):
        if self.path.startswith('/saw?'): from urllib.parse import unquote; self.note('PAGE ' + unquote(self.path[5:])); return self.out(200, '{}')
        if self.path == '/v1/device-watch/news':
            if self.headers.get('x-watch-key') != KEY: return self.out(401, '{"error":{"code":"unauthenticated"}}')
            self.note('ASKED FOR NEWS'); news = []
            if os.path.exists(LOG + '.order'): os.remove(LOG + '.order'); news = [{'id': 'n1', 'title': 'Naya order ZB-TEST', 'body': 'Rs 1,200, Khairpur Tamewali', 'link': '/admin/store?tab=orders', 'order': True}]
            return self.out(200, json.dumps({'news': news}))
        if self.path == '/v1/cities': return self.out(200, '{"cities":[]}')
        self.out(200, PAGE, 'text/html')
http.server.ThreadingHTTPServer(('0.0.0.0', 8099), H).serve_forever()
