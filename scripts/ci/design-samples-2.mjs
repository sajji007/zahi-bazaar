// CI only (second round): refreshed versions of today's screens, plus computer-size samples. Picture samples for the owner to choose from before anything is built.
// For each part (customer, seller, admin, language) it takes a phone screenshot of the current screen
// (demo data on this runner) and draws 4 phone mockups of possible new designs next to it, numbered 1–4.
// Saves one JPEG sheet per part to ./sheets and, with PRINT_SHOTS=1, prints them into the log as base64.
import { chromium } from 'playwright';
import { createHmac } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';

const WEB = process.env.WEB_URL ?? 'http://127.0.0.1:3000';
const API = process.env.API_URL ?? 'http://127.0.0.1:8787';
const PW = process.env.DEMO_PASSWORD;
mkdirSync('cur', { recursive: true }); mkdirSync('sheets', { recursive: true });

function totp(secret) {
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const ch of secret.replace(/=+$/, '').toUpperCase()) bits += alpha.indexOf(ch).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const ctr = Buffer.alloc(8); ctr.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac('sha1', key).update(ctr).digest(); const o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1e6)).padStart(6, '0');
}
async function post(path, body, token) {
  const r = await fetch(`${API}/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  return r.json();
}
async function tokens(phone, mfaFile) {
  const t = await post('/auth/login', { identifier: phone, password: PW });
  if (mfaFile && existsSync(mfaFile)) {
    const v = await post('/auth/mfa/verify', { code: totp(readFileSync(mfaFile, 'utf8').trim()) }, t.accessToken);
    if (v.accessToken) t.accessToken = v.accessToken;
  }
  return t;
}

const cities = (await (await fetch(`${API}/v1/cities`)).json()).cities;
const kpt = cities.find((c) => c.slug === 'khairpur-tamewali');
const items = (await (await fetch(`${API}/v1/search?limit=5`, { headers: { 'x-city': kpt.slug, 'x-city-id': kpt.id } })).json()).items;
const product = items[0];

const browser = await chromium.launch();
async function current(name, path, { auth, locale = 'en', before, desktop = false } = {}) {
  const ctx = await browser.newContext(desktop ? { viewport: { width: 1366, height: 800 }, deviceScaleFactor: 1 }
    : { viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true });
  await ctx.addInitScript(([slug, id, loc, a]) => {
    localStorage.setItem('zb_city', slug); localStorage.setItem('zb_city_id', id); localStorage.setItem('zb_locale', loc);
    if (a) { sessionStorage.setItem('zb_access', a.accessToken); localStorage.setItem('zb_refresh', a.refreshToken); }
  }, [kpt.slug, kpt.id, locale, auth ?? null]);
  const page = await ctx.newPage();
  if (before) await before(page);
  await page.goto(WEB + path, { waitUntil: 'networkidle' }).catch(() => {});
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `cur/${name}.png` });
  await ctx.close();
  return `cur/${name}.png`;
}

const cust = PW ? await tokens('+923000000001') : null;
const seller = PW ? await tokens('+923000000011') : null;
const admin = PW ? await tokens('+923000000090', process.env.DEMO_MFA_FILE) : null;
const cur = {
  customer: await current('customer-cart', '/cart', { auth: cust, before: async (page) => {
    await page.goto(WEB + `/p/${product.slug}`, { waitUntil: 'networkidle' });
    await page.locator('button', { hasText: /add to cart/i }).first().click().catch(() => {});
    await page.waitForTimeout(600);
  } }),
  seller: await current('seller-center', '/seller', { auth: seller }),
  admin: await current('admin', '/admin', { auth: admin }),
  language: await current('home', '/'),
  webDesk: await current('home-desktop', '/', { desktop: true }),
  adminDesk: await current('admin-desktop', '/admin', { auth: admin, desktop: true }),
};

// ---------------------------------------------------------------- mockup drawing
const B = '#1649A5', N = '#10254C', O = '#E87918', G = '#1E9E5A', R = '#D64545';
const css = `
*{box-sizing:border-box;margin:0;padding:0} body{font-family:'Noto Sans','Noto Naskh Arabic',Arial,sans-serif;background:#E9EDF3;padding:28px;color:#18202E}
h1{font-size:30px;color:${N};margin-bottom:6px} .sub{font-size:17px;color:#4A5568;margin-bottom:22px}
.row{display:flex;gap:26px;align-items:flex-start}
.col{width:300px} .label{font-size:22px;font-weight:800;color:${N};margin-bottom:4px;display:flex;gap:8px;align-items:center}
.num{background:${O};color:#fff;border-radius:50%;width:34px;height:34px;display:inline-flex;align-items:center;justify-content:center;font-size:20px}
.num.cur{background:#718096;border-radius:8px;width:auto;padding:0 10px}
.desc{font-size:14.5px;color:#4A5568;min-height:44px;margin-bottom:8px;line-height:1.35}
.phone{width:300px;height:620px;border-radius:30px;background:#111;padding:10px;box-shadow:0 8px 24px rgba(0,0,0,.18)}
.scr{width:100%;height:100%;border-radius:22px;background:#F3F5F8;overflow:hidden;position:relative;font-size:13px}
.scr img{width:100%;display:block}
.top{background:${N};color:#fff;padding:10px 12px;font-weight:700;display:flex;justify-content:space-between;align-items:center}
.card{background:#fff;border-radius:12px;margin:8px 10px;padding:10px;box-shadow:0 1px 3px rgba(0,0,0,.07)}
.muted{color:#718096;font-size:12px} .b{font-weight:700} .big{font-size:20px;font-weight:800}
.btn{display:block;text-align:center;border-radius:12px;padding:13px;font-weight:800;color:#fff;background:${O};font-size:16px;margin:8px 10px}
.btn.s{background:${B}} .btn.g{background:${G}} .btn.r{background:${R}} .btn.w{background:#fff;color:${B};border:2px solid ${B}}
.pill{display:inline-block;padding:4px 10px;border-radius:20px;font-size:12px;font-weight:700;color:#fff}
.fl{display:flex;justify-content:space-between;align-items:center;gap:6px} .tabs{position:absolute;bottom:0;left:0;right:0;background:#fff;display:flex;border-top:1px solid #DDE3EC}
.tabs div{flex:1;text-align:center;padding:8px 0;font-size:11px;color:#718096} .tabs .on{color:${O};font-weight:800}
.ic{font-size:20px;display:block} .tile{flex:1;border-radius:12px;padding:12px;color:#fff;text-align:center}
.tile .big{font-size:28px} .ur{font-family:'Noto Naskh Arabic',serif;direction:rtl}
.bar{height:12px;border-radius:6px;background:${B}} .step{flex:1;text-align:center;font-size:11px;color:#718096}
.step b{display:block;width:26px;height:26px;border-radius:50%;background:#CBD5E0;color:#fff;margin:0 auto 3px;line-height:26px}
.step.on b{background:${O}} .step.done b{background:${G}} input.f{width:100%;border:1px solid #CBD5E0;border-radius:8px;padding:9px;font-size:13px;margin-top:4px;background:#fff}
.sheet{position:absolute;left:0;right:0;bottom:0;background:#fff;border-radius:18px 18px 0 0;box-shadow:0 -6px 20px rgba(0,0,0,.18);padding:6px 0 10px}
.dim{position:absolute;inset:0;background:rgba(0,0,0,.35)}
`;
const phone = (inner) => `<div class="phone"><div class="scr">${inner}</div></div>`;
const col = (n, title, desc, inner) => `<div class="col"><div class="label"><span class="num${n === 'Abhi' ? ' cur' : ''}">${n}</span>${title}</div><div class="desc">${desc}</div>${phone(inner)}</div>`;
const img = (f) => `<img src="data:image/png;base64,${readFileSync(f).toString('base64')}">`;
const top = (t, r = '') => `<div class="top"><span>${t}</span><span>${r}</span></div>`;
const price = 'Rs 450';

const css2 = css + `
.desk{width:1220px;border-radius:12px;background:#fff;box-shadow:0 8px 24px rgba(0,0,0,.18);overflow:hidden;margin-bottom:8px}
.win{background:#2D3748;color:#E2E8F0;font-size:13px;padding:6px 12px;display:flex;gap:18px;align-items:center}
.win .t{flex:1;text-align:center;color:#CBD5E0} .dots span{display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:5px}
.bro{background:#E2E8F0;padding:7px 12px;font-size:13px;color:#4A5568;display:flex;gap:10px;align-items:center}
.bro .u{flex:1;background:#fff;border-radius:16px;padding:4px 12px}
.dview{height:700px;background:#F3F5F8;overflow:hidden;position:relative;font-size:14px}
.dview img{width:100%;display:block}
.dhead{background:${N};color:#fff;padding:12px 28px;display:flex;align-items:center;gap:18px}
.dhead .logo{font-weight:800;font-size:20px} .dsearch{flex:1;background:#fff;border-radius:22px;padding:10px 18px;color:#718096}
.chip{background:rgba(255,255,255,.12);border-radius:18px;padding:6px 12px;font-size:13px}
.catrow{display:flex;gap:14px;padding:14px 28px;background:#fff;border-bottom:1px solid #E2E8F0}
.cat{display:flex;flex-direction:column;align-items:center;gap:4px;font-size:12px;width:86px}
.cat i{font-style:normal;font-size:26px;width:56px;height:56px;border-radius:50%;background:#EEF2F8;display:flex;align-items:center;justify-content:center}
.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:14px;padding:0 28px}
.pc{background:#fff;border-radius:12px;padding:10px;box-shadow:0 1px 3px rgba(0,0,0,.07)} .pc .im{height:110px;border-radius:8px;background:#EEF2F8;display:flex;align-items:center;justify-content:center;font-size:44px}
.side{width:220px;background:${N};color:#CBD5E0;height:100%;padding:16px 0;position:absolute;left:0;top:0}
.side div{padding:10px 20px;font-size:14px} .side .on{background:rgba(255,255,255,.1);color:#fff;border-left:4px solid ${O}}
.side .h{font-size:11px;text-transform:uppercase;color:#718096;padding:14px 20px 4px}
.main{position:absolute;left:220px;right:0;top:0;bottom:0;padding:20px 26px}
table.t2{width:100%;border-collapse:collapse;background:#fff;border-radius:10px;overflow:hidden;font-size:13px}
table.t2 td,table.t2 th{padding:9px 12px;border-bottom:1px solid #EDF2F7;text-align:left} table.t2 th{background:#F7FAFC;color:#4A5568}
`;
const pillOn = `<span style="background:#fff;border-radius:20px;padding:3px;display:inline-flex;font-size:12px"><span style="background:${O};color:#fff;border-radius:16px;padding:2px 9px">EN</span><span style="color:${N};padding:2px 9px" class="ur">اردو</span></span>`;
const hdr = (right = '🛒 2') => `<div class="top" style="padding:9px 12px"><span>🛒 ZAHI BAZAAR</span><span style="display:flex;gap:8px;align-items:center;font-size:12px">${right}</span></div>`;
const cityChip = `<div style="background:${N};padding:0 12px 10px"><div style="display:flex;gap:8px"><span class="pill" style="background:rgba(255,255,255,.15)">📍 Khairpur Tamewali ▾</span></div>
  <div style="background:#fff;border-radius:20px;padding:9px 14px;margin-top:8px;color:#718096">🔍 Saman ya dukaan talash karein…</div></div>`;

const phoneSheets = {
  'refresh-customer-seller': { title: 'Pehla hissa thoda naya · Customer aur Seller', sub: 'Baayein: abhi. Daayein: wahi screen, thoda saaf aur asaan. Kaam wahi, sirf dikhawat aur button.',
    cols: [
      ['Abhi', 'Customer cart', 'Abhi: "Check total" alag dabana parta hai.', img(cur.customer)],
      ['A', 'Customer cart, naya', 'Total khud dikhe, pata card mein, neeche ek bara button.', `${hdr()}
        <div style="padding:10px 12px" class="big">Cart</div>
        <div class="card fl"><div style="width:48px;height:48px;border-radius:8px;background:#EEF2F8;display:flex;align-items:center;justify-content:center;font-size:24px">🍚</div>
          <div style="flex:1"><div class="b">Sugar 1 kg</div><div class="muted">Demo Kiryana Store</div></div><div style="text-align:right"><div class="b" style="color:${O}">Rs 160</div><div class="b">−  1  +</div></div></div>
        <div class="card"><div class="fl"><span class="b">📍 Ghar · House 10, Street 3</span><span style="color:${B}">Badlein</span></div><div class="muted">Khairpur Tamewali</div></div>
        <div class="card"><div class="fl"><span>Saman</span><span>Rs 160</span></div><div class="fl"><span>Delivery</span><span>Rs 50</span></div>
          <div class="fl" style="margin-top:4px"><span class="b">Kul</span><span class="big">Rs 210</span></div><div class="muted">💵 Cash on delivery</div></div>
        <div class="muted" style="padding:0 14px">🎟️ Coupon hai? <span style="color:${B}">Lagayein</span></div>
        <div style="position:absolute;bottom:10px;left:0;right:0"><div class="btn">Order karein · Rs 210</div></div>`],
      ['Abhi', 'Seller Center', 'Abhi: lambi checklist aur chhote tabs neeche.', img(cur.seller)],
      ['A', 'Seller Center, naya', 'Upar aaj ka hisaab, bare tab icons ke sath, checklist ek line mein.', `${hdr('🔔 2')}
        <div style="padding:10px 12px"><div class="muted">Assalam o Alaikum</div><div class="big">Demo Kiryana Traders</div></div>
        <div class="card"><div class="fl"><span class="b">Dukaan tayyar: 5 / 6</span><span style="color:${B}">Baqi: map par jagah</span></div><div style="height:8px;border-radius:4px;background:#E2E8F0;margin-top:6px"><div class="bar" style="width:83%;height:8px;background:${G}"></div></div></div>
        <div class="fl" style="padding:4px 10px;gap:8px"><div class="tile" style="background:${R}"><div class="big">2</div>Naye orders</div><div class="tile" style="background:${B}"><div class="big">12</div>Products</div><div class="tile" style="background:${G}"><div class="big" style="font-size:18px">Rs 3,400</div>Aaj ki sale</div></div>
        <div class="card" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;text-align:center">${[['📦', 'Orders'], ['🏷️', 'Products'], ['🏪', 'Meri dukaan'], ['🚚', 'Delivery'], ['📄', 'Documents'], ['💰', 'Kamai']].map(([i, t]) => `<div style="background:#F3F5F8;border-radius:10px;padding:10px 4px"><span class="ic">${i}</span>${t}</div>`).join('')}</div>`],
    ] },
  'refresh-admin-home': { title: 'Pehla hissa thoda naya · Admin aur Home', sub: 'Baayein: abhi. Daayein: wahi screen, thoda saaf aur asaan.',
    cols: [
      ['Abhi', 'Admin', 'Abhi: lambi menu list.', img(cur.admin)],
      ['A', 'Admin, naya', 'Menu khaanon mein, har khaane par ginti ke saath ke kitne kaam baqi hain.', `${hdr('🔔 3')}
        <div style="padding:10px 12px" class="big">Admin</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:0 10px">${[['📊', 'Dashboard', ''], ['🧾', 'Orders', '12'], ['🏪', 'Sellers', '3'], ['🏷️', 'Product check', '7'], ['💰', 'Commission', ''], ['🏙️', 'Cities', ''], ['⚙️', 'Settings', ''], ['🎛️', 'Features', ''], ['🔐', 'Roles', ''], ['📜', 'Audit log', '']].map(([i, t, n]) => `<div class="card" style="margin:0;position:relative;text-align:center;padding:12px 4px"><span class="ic">${i}</span>${t}${n ? `<span class="pill" style="background:${R};position:absolute;top:6px;right:6px">${n}</span>` : ''}</div>`).join('')}</div>`],
      ['Abhi', 'Home', 'Abhi: bara banner, chhota "اردو" link.', img(cur.language)],
      ['A', 'Home, naya', 'Search upar, gol category icons, saaf EN | اردو switch.', `${hdr(pillOn)}${cityChip}
        <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;padding:12px 8px;background:#fff">${[['🛒', 'Grocery'], ['💧', 'Paani'], ['🍲', 'Food'], ['📱', 'Mobiles'], ['👕', 'Kapre'], ['👟', 'Shoes'], ['💍', 'Jewelry'], ['➕', 'Aur']].map(([i, t]) => `<div class="cat" style="width:auto"><i>${i}</i>${t}</div>`).join('')}</div>
        <div class="card" style="background:${B};color:#fff"><div class="b">Khairpur Tamewali ki dukaanein, ab phone par</div><div style="font-size:12px;opacity:.85">Cash on delivery · ghar tak</div></div>
        <div style="padding:4px 12px" class="b">Aaj ki behtareen cheezein</div>
        <div class="fl" style="padding:0 10px;gap:8px">${['🍚 Rs 160', '🥛 Rs 220'].map((x) => `<div class="card" style="margin:0;flex:1;text-align:center"><div style="font-size:30px">${x.split(' ')[0]}</div><span class="b" style="color:${O}">${x.split(' ').slice(1).join(' ')}</span></div>`).join('')}</div>`],
    ] },
};

const browserBar = (url) => `<div class="bro"><span>← → ⟳</span><span class="u">🔒 ${url}</span></div>`;
const winBar = (title, menu) => `<div class="win"><span class="dots"><span style="background:#FC8181"></span><span style="background:#F6E05E"></span><span style="background:#68D391"></span></span>${menu}<span class="t">${title}</span></div>`;
const exeMenu = `<span>Zahi Bazaar</span><span>⟳ Refresh</span><span>View</span><span>Help</span>`;
const desk = (label, desc, top, inner) => `<div style="margin-bottom:26px"><div class="label"><span class="num${label === 'Abhi' ? ' cur' : ''}">${label}</span>${desc}</div>
  <div class="desk">${top}<div class="dview">${inner}</div></div></div>`;
const prod = (e, n, p, s) => `<div class="pc"><div class="im">${e}</div><div class="b" style="margin-top:6px">${n}</div><div class="muted">${s}</div><div class="b" style="color:${O}">${p}</div></div>`;
const products = [['🍚', 'Sugar 1 kg', 'Rs 160', 'Demo Kiryana'], ['🥛', 'Doodh 1L', 'Rs 220', 'Demo Kiryana'], ['💧', 'Paani 19L', 'Rs 150', 'Neer Water'], ['🫖', 'Chai 475g', 'Rs 520', 'Demo Kiryana'], ['💡', 'LED Bulb 12W', 'Rs 380', 'Electric House']];

const deskSheets = {
  'desktop-website': { title: 'Website computer par', sub: 'Upar: abhi. Neeche 2 thode naye tareeqe. Number chunein ya "jaisa hai".', items: [
    ['Abhi', 'Ab jaisa hai', browserBar('bazaar.zahi.pk'), img(cur.webDesk)],
    [1, 'Saaf header, gol categories, products ka jaal', browserBar('bazaar.zahi.pk'), `<div class="dhead"><span class="logo">🛒 ZAHI BAZAAR</span><span class="chip">📍 Khairpur Tamewali ▾</span>
      <span class="dsearch">🔍 Saman ya dukaan talash karein…</span>${pillOn}<span>👤 Login</span><span>🛒 Cart</span></div>
      <div class="catrow">${[['🛒', 'Grocery'], ['💧', 'Paani'], ['🍲', 'Food'], ['📱', 'Mobiles'], ['💡', 'Electronics'], ['👕', 'Kapre'], ['👟', 'Shoes'], ['💍', 'Jewelry'], ['🧸', 'Bachay'], ['📚', 'Kitaabein']].map(([i, t]) => `<div class="cat"><i>${i}</i>${t}</div>`).join('')}</div>
      <div style="margin:16px 28px;border-radius:14px;background:linear-gradient(90deg,${N},${B});color:#fff;padding:26px 30px;display:flex;justify-content:space-between;align-items:center">
        <div><div style="font-size:26px;font-weight:800">Khairpur Tamewali ki dukaanein, ab ghar baithe</div><div style="opacity:.85;margin-top:6px">Cash on delivery · aksar 45 minute mein</div></div>
        <div class="btn" style="margin:0;padding:14px 26px">Shopping shuru karein</div></div>
      <div style="padding:0 28px 10px" class="b">Aaj ki behtareen cheezein</div><div class="grid">${products.map((p) => prod(...p)).join('')}</div>`],
    [2, 'Baayein categories, Daraz jaisa bazaar', browserBar('bazaar.zahi.pk'), `<div class="dhead"><span class="logo">🛒 ZAHI BAZAAR</span><span class="dsearch">🔍 Talash karein…</span><span class="chip">📍 KPT ▾</span>${pillOn}<span>🛒 2</span></div>
      <div style="display:flex;gap:16px;padding:16px 28px">
        <div style="width:220px;background:#fff;border-radius:12px;padding:8px 0">${['🛒 Grocery', '💧 Drinking Water', '🍲 Food', '📱 Mobiles', '💡 Electronics', '👕 Kapre', '👟 Shoes', '💍 Jewelry', '🏠 Ghar aur kitchen'].map((c, i) => `<div style="padding:9px 16px;${i === 0 ? `background:#FFF4EA;color:${O};font-weight:700` : ''}">${c}</div>`).join('')}</div>
        <div style="flex:1"><div style="border-radius:14px;background:${O};color:#fff;padding:22px 26px;margin-bottom:14px"><div style="font-size:24px;font-weight:800">Flash sale · aaj raat tak</div><div>Grocery par khaas qeematein</div></div>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:12px">${products.slice(0, 4).map((p) => prod(...p)).join('')}</div>
          <div class="fl" style="margin-top:12px;gap:12px">${['🏪 Demo Kiryana · ⭐ 4.8', '💧 Neer Water · ⭐ 4.9', '💡 Electric House · ⭐ 4.6'].map((s) => `<div class="pc" style="flex:1" ><span class="b">${s}</span><div class="muted">Dukaan dekhein →</div></div>`).join('')}</div></div></div>`],
  ] },
  'desktop-exe': { title: 'Windows app (EXE) · Admin', sub: 'Upar: abhi. Neeche 2 thode naye tareeqe. Number chunein ya "jaisa hai".', items: [
    ['Abhi', 'Ab jaisa hai', winBar('Zahi Bazaar Admin', exeMenu), img(cur.adminDesk)],
    [1, 'Baayein pakki menu, beech mein "Aaj" ka kaam', winBar('Zahi Bazaar Admin 0.3.1', exeMenu), `<div class="side"><div style="color:#fff;font-weight:800;font-size:17px;padding:4px 20px 12px">🛒 ZAHI BAZAAR</div>
      <div class="h">Roz ka kaam</div><div class="on">📊 Aaj</div><div>🧾 Orders <span class="pill" style="background:${R}">12</span></div><div>🏪 Sellers <span class="pill" style="background:${O}">3</span></div><div>🏷️ Product check <span class="pill" style="background:${B}">7</span></div>
      <div class="h">Paisa</div><div>💰 Commission</div><div>🏦 Finance</div><div class="h">Settings</div><div>🏙️ Cities</div><div>🎛️ Features</div><div>💾 Backup</div></div>
      <div class="main"><div class="fl"><span class="big" style="font-size:24px">Aaj · 21 December</span><span class="muted">Aakhri backup: aaj 9:10 AM ✓</span></div>
        <div class="fl" style="gap:14px;margin:16px 0">${[[O, '3', 'Naye seller'], [B, '7', 'Products check'], [G, '12', 'Aaj ke orders'], [N, 'Rs 2,340', 'Aaj ki kamai']].map(([c, n, t]) => `<div class="tile" style="background:${c};padding:18px"><div class="big">${n}</div>${t}</div>`).join('')}</div>
        <table class="t2"><tr><th>Order</th><th>Customer</th><th>Dukaan</th><th>Rakam</th><th>Haal</th></tr>${[['#ZB-1042', 'Ali', 'Demo Kiryana', 'Rs 1,790', ['Naya', R]], ['#ZB-1041', 'Sana', 'Demo Kiryana', 'Rs 520', ['Packing', O]], ['#ZB-1040', 'Usman', 'Neer Water', 'Rs 300', ['Raste mein', B]], ['#ZB-1039', 'Bilal', 'Electric House', 'Rs 980', ['Pohanch gaya', G]]].map(([a, b, c, d, [e, col]]) => `<tr><td class="b">${a}</td><td>${b}</td><td>${c}</td><td>${d}</td><td><span class="pill" style="background:${col}">${e}</span></td></tr>`).join('')}</table></div>`],
    [2, 'Upar tabs, bare khaane aur graph', winBar('Zahi Bazaar Admin 0.3.1', exeMenu), `<div class="dhead" style="padding:10px 24px"><span class="logo">🛒 Admin</span>${['Aaj', 'Orders', 'Sellers', 'Products', 'Kamai', 'Settings'].map((t, i) => `<span class="chip" style="${i === 0 ? `background:${O}` : ''}">${t}</span>`).join('')}<span class="dsearch" style="max-width:320px">🔍 Order no., phone ya dukaan…</span></div>
      <div style="padding:18px 24px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px">
        ${[[O, '3', 'Naye seller', 'Check karein →'], [B, '7', 'Products check', 'Shuru karein →'], [G, '12', 'Aaj ke orders', 'Dekhein →']].map(([c, n, t, a]) => `<div class="tile" style="background:${c};text-align:left;padding:20px"><div class="big" style="font-size:34px">${n}</div><div>${t}</div><div style="margin-top:8px;font-weight:700">${a}</div></div>`).join('')}
        <div class="pc" style="grid-column:span 2"><div class="b">Is hafte ki kamai · Rs 14,600</div><div class="fl" style="align-items:flex-end;height:170px;margin-top:10px">${[40, 65, 30, 80, 55, 90, 70].map((h) => `<div style="width:60px;height:${h}%;background:${B};border-radius:6px"></div>`).join('')}</div></div>
        <div class="pc"><div class="b">Sab se zyada bikne wali</div>${['Atta 10kg · 34', 'Paani 19L · 28', 'Doodh 1L · 25', 'Chai 475g · 12'].map((x) => `<div class="fl" style="padding:7px 0;border-bottom:1px solid #EDF2F7"><span>${x.split(' · ')[0]}</span><b>${x.split(' · ')[1]}</b></div>`).join('')}</div></div>`],
  ] },
};

const out = [];
async function render(key, html, width) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: 1.5 });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: 'load' }); await page.waitForTimeout(400);
  const file = `sheets/zahi-bazaar-${key}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 70, fullPage: true });
  out.push(file); await ctx.close();
}
for (const [key, s] of Object.entries(phoneSheets)) {
  await render(key, `<!doctype html><html><head><meta charset="utf-8"><style>${css2}</style></head><body>
    <h1>${s.title}</h1><div class="sub">${s.sub}</div><div class="row">${s.cols.map((c) => col(...c)).join('')}</div></body></html>`, 1340);
}
for (const [key, s] of Object.entries(deskSheets)) {
  await render(key, `<!doctype html><html><head><meta charset="utf-8"><style>${css2}</style></head><body>
    <h1>${s.title}</h1><div class="sub">${s.sub}</div>${s.items.map((d) => desk(...d)).join('')}</body></html>`, 1290);
}
await browser.close();
if (process.env.PRINT_SHOTS === '1') {
  for (const f of out) {
    const b64 = readFileSync(f).toString('base64');
    console.log(`==SHOT ${f} ${b64.length}==`);
    for (let i = 0; i < b64.length; i += 8000) console.log(b64.slice(i, i + 8000));
    console.log('==END==');
  }
}
console.log(`sheets: ${out.length}`);
