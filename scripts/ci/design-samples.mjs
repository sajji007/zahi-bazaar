// CI only: picture samples for the owner to choose from before anything is built.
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
async function current(name, path, { auth, locale = 'en', before } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 2, isMobile: true });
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

const sheets = {
  customer: {
    title: 'Customer · order karna', sub: 'Abhi wala screen, aur 4 naye tareeqe. Number bata dein, ya "jaisa hai rehne dein".',
    cols: [
      ['Abhi', 'Ab jaisa hai', 'Cart page: pata alag form, phir "Check total", phir order.', img(cur.customer)],
      [1, 'Ek page par order', 'Saved pata, cheezein aur total ek hi jagah. Neeche ek bara button.', `${top('Order confirm karein')}
        <div class="card"><div class="fl"><span class="b">📍 Ghar · People Bazar</span><span style="color:${B}">Badlein</span></div><div class="muted">Khairpur Tamewali · 0305 …</div></div>
        <div class="card"><div class="fl"><span>Atta 10kg × 1</span><b>Rs 1,250</b></div><div class="fl" style="margin-top:6px"><span>Doodh 1L × 2</span><b>Rs 440</b></div></div>
        <div class="card"><div class="fl"><span>Delivery</span><span>Rs 100</span></div><div class="fl" style="margin-top:4px"><span class="b">Kul total</span><span class="big">Rs 1,790</span></div>
        <div class="muted" style="margin-top:4px">💵 Cash on delivery · ~45 min</div></div>
        <div style="position:absolute;bottom:10px;left:0;right:0"><div class="btn">Order karein · Rs 1,790</div></div>`],
      [2, '"Abhi khareedein" button', 'Product page se seedha neeche ek chhota confirm khulta hai, cart ki zaroorat nahi.', `${top('Product')}
        <div style="height:170px;background:#DDE6F4;display:flex;align-items:center;justify-content:center;font-size:60px">🛍️</div>
        <div class="card"><div class="b">Atta 10kg</div><div class="big" style="color:${O}">Rs 1,250</div></div>
        <div class="dim"></div><div class="sheet"><div style="padding:6px 14px" class="b">Jaldi order</div>
        <div class="card"><div class="fl"><span>Qty</span><span class="b">−  1  +</span></div><div class="fl" style="margin-top:6px"><span>📍 Ghar · People Bazar</span></div>
        <div class="fl" style="margin-top:6px"><span class="b">Total</span><span class="b">Rs 1,350</span></div></div><div class="btn">Order karein</div></div>`],
      [3, 'Pichla order dobara', 'Home par "phir se mangwayein" aur saved pate. Roz ka saman 2 tap mein.', `${top('Zahi Bazaar', '🛒')}
        <div class="card"><div class="b">🔁 Phir se mangwayein</div><div class="muted">Pichla order · 12 Dec</div><div class="muted" style="margin:4px 0">Atta 10kg, Doodh 1L ×2, Chai 475g</div>
        <div class="btn" style="margin:6px 0 0">Wahi order dobara · Rs 1,790</div></div>
        <div class="card"><div class="b">Grocery</div><div class="fl" style="margin-top:8px">${['🍚', '🥛', '🫖', '🧴'].map((e) => `<div style="font-size:30px;background:#F3F5F8;border-radius:10px;padding:8px">${e}</div>`).join('')}</div></div>
        <div class="card"><div class="b">Paani 19L</div><div class="fl"><span class="muted">Har hafte</span><span class="btn s" style="margin:0;padding:8px 14px;font-size:13px">Mangwayein</span></div></div>`],
      [4, '3 asaan qadam', 'Upar progress: Cart → Pata → Confirm. Har qadam par ek hi bara button.', `${top('Checkout')}
        <div class="fl" style="padding:12px 10px;background:#fff"><div class="step done"><b>✓</b>Cart</div><div class="step on"><b>2</b>Pata</div><div class="step"><b>3</b>Confirm</div></div>
        <div class="card"><div class="b">Kahan bhejein?</div>
        <div class="card" style="margin:8px 0;border:2px solid ${O}">📍 Ghar · People Bazar</div><div class="card" style="margin:8px 0">🏪 Dukaan · Main Bazar</div>
        <div style="color:${B};font-weight:700;margin-top:4px">+ Naya pata</div></div>
        <div style="position:absolute;bottom:10px;left:0;right:0"><div class="btn">Aage · Confirm</div></div>`],
    ],
  },
  seller: {
    title: 'Seller · dukaan wala phone par', sub: 'Abhi wala Seller Center, aur 4 naye tareeqe.',
    cols: [
      ['Abhi', 'Ab jaisa hai', 'Seller Center: tabs aur tables, computer jaisa.', img(cur.seller)],
      [1, 'Aaj ke orders, bare button', 'Khulte hi aaj ke naye orders. Har order par "Qabool" aur "Bhej diya".', `${top('Meri dukaan', '🔔 2')}
        <div style="padding:8px 12px" class="b">Aaj ke naye orders (2)</div>
        <div class="card"><div class="fl"><span class="b">#ZB-1042 · Ali</span><span class="pill" style="background:${R}">Naya</span></div><div class="muted">Atta 10kg, Doodh ×2 · Rs 1,790 · Cash</div>
        <div class="fl" style="margin-top:8px"><span class="btn g" style="flex:1;margin:0">✓ Qabool</span><span class="btn w" style="flex:1;margin:0">📞 Call</span></div></div>
        <div class="card"><div class="fl"><span class="b">#ZB-1041 · Sana</span><span class="pill" style="background:${O}">Packing</span></div><div class="muted">Chai 475g · Rs 520</div>
        <div class="btn s" style="margin:8px 0 0">🚚 Bhej diya</div></div>`],
      [2, 'App jaisi neeche tabs', 'Neeche 4 bare tab: Orders, Products, Dukaan, Kamai. Har kaam ek tap door.', `${top('Orders')}
        <div class="card"><div class="fl"><span class="b">#ZB-1042</span><span class="pill" style="background:${R}">Naya</span></div><div class="muted">Rs 1,790 · 5 min pehle</div></div>
        <div class="card"><div class="fl"><span class="b">#ZB-1041</span><span class="pill" style="background:${O}">Packing</span></div><div class="muted">Rs 520 · 20 min pehle</div></div>
        <div class="card"><div class="fl"><span class="b">#ZB-1039</span><span class="pill" style="background:${G}">Pohanch gaya</span></div><div class="muted">Rs 980 · kal</div></div>
        <div class="tabs"><div class="on"><span class="ic">📦</span>Orders</div><div><span class="ic">🏷️</span>Products</div><div><span class="ic">🏪</span>Dukaan</div><div><span class="ic">💰</span>Kamai</div></div>`],
      [3, 'Rang wale khaane', 'Orders 3 rang ke khaanon mein: Naya (laal), Packing (narangi), Bhej diya (hara).', `${top('Orders board')}
        <div class="fl" style="padding:10px;gap:6px"><div class="tile" style="background:${R}"><div class="big">2</div>Naye</div><div class="tile" style="background:${O}"><div class="big">1</div>Packing</div><div class="tile" style="background:${G}"><div class="big">5</div>Bhej diye</div></div>
        <div style="padding:2px 12px" class="b" >Naye</div>
        <div class="card" style="border-left:5px solid ${R}"><span class="b">Ali · Rs 1,790</span><div class="muted">Atta, Doodh</div></div>
        <div class="card" style="border-left:5px solid ${R}"><span class="b">Usman · Rs 300</span><div class="muted">Paani 19L</div></div>
        <div class="muted" style="text-align:center">Order par tap → agla qadam</div>`],
      [4, 'Photo se jaldi product', 'Sirf photo, naam aur qeemat. Baqi baad mein. Stock − / + seedha list mein.', `${top('Naya product')}
        <div class="card" style="height:130px;display:flex;align-items:center;justify-content:center;flex-direction:column;border:2px dashed #A0AEC0"><span style="font-size:36px">📷</span><span class="b">Photo khenchein</span></div>
        <div class="card"><div class="muted">Naam</div><input class="f" value="Atta 10kg"><div class="muted" style="margin-top:6px">Qeemat (Rs)</div><input class="f" value="1250"></div>
        <div class="card fl"><span class="b">Stock</span><span class="big">−  12  +</span></div>
        <div class="btn">Save · dukaan mein lagayein</div>`],
    ],
  },
  admin: {
    title: 'Admin · aap ka control room', sub: 'Abhi wala Admin, aur 4 naye tareeqe.',
    cols: [
      ['Abhi', 'Ab jaisa hai', 'Dashboard: numbers aur lambi menu list.', img(cur.admin)],
      [1, '"Aaj" screen', 'Khulte hi woh kaam jo aap ka intezar kar rahe hain, bare khaanon mein.', `${top('Aaj · 21 Dec')}
        <div class="fl" style="padding:10px;gap:8px"><div class="tile" style="background:${O}"><div class="big">3</div>Naye seller</div><div class="tile" style="background:${B}"><div class="big">7</div>Products check</div></div>
        <div class="fl" style="padding:0 10px 10px;gap:8px"><div class="tile" style="background:${G}"><div class="big">12</div>Aaj ke orders</div><div class="tile" style="background:${R}"><div class="big">1</div>Shikayat</div></div>
        <div class="card fl"><span>Aaj ki kamai</span><span class="big" style="color:${G}">Rs 2,340</span></div>
        <div class="btn s">Seller check karein →</div>`],
      [2, 'Ek ek kar ke approve', 'Naya seller ya product ek card mein, neeche "Approve" / "Reject". Agla khud aa jata hai.', `${top('Check · 1 / 7')}
        <div style="height:170px;background:#DDE6F4;display:flex;align-items:center;justify-content:center;font-size:60px">👟</div>
        <div class="card"><div class="b">Joggers size 42</div><div class="muted">Ali Shoes · Rs 2,200 · Shoes</div><div class="muted">Tafseel: nayi joggers, 3 rang</div></div>
        <div class="fl" style="padding:0 10px;gap:8px"><span class="btn g" style="flex:1;margin:0">✓ Approve</span><span class="btn r" style="flex:1;margin:0">✕ Reject</span></div>
        <div class="muted" style="text-align:center;margin-top:8px">Agla: Chai 475g</div>`],
      [3, 'Kamai pehle', 'Upar is hafte ki kamai ka graph, kis category aur kis dukaan se kitna aaya.', `${top('Kamai')}
        <div class="card"><div class="muted">Is hafte</div><div class="big" style="color:${G}">Rs 14,600</div>
        <div class="fl" style="align-items:flex-end;height:90px;margin-top:8px">${[40, 65, 30, 80, 55, 90, 70].map((h) => `<div style="width:24px;height:${h}%;background:${B};border-radius:4px"></div>`).join('')}</div>
        <div class="fl muted"><span>Pir</span><span>Mangal</span><span>Budh</span><span>Jum</span><span>Itw</span></div></div>
        <div class="card"><div class="fl"><span>Grocery</span><b>Rs 6,200</b></div><div class="bar" style="width:80%;margin:4px 0 8px"></div><div class="fl"><span>Shoes</span><b>Rs 4,100</b></div><div class="bar" style="width:55%;margin-top:4px;background:${O}"></div></div>`],
      [4, 'Sab kuch ek search mein', 'Upar ek search: order number, phone ya dukaan ka naam likhein, seedha woh khul jaye.', `${top('Admin')}
        <div style="padding:10px"><input class="f" value="0305 623…" style="font-size:15px;padding:12px;border:2px solid ${B}"></div>
        <div class="card"><div class="muted">Customer</div><div class="b">Sajid · 0305 6236 …</div><div class="muted">3 orders · aakhri 20 Dec</div></div>
        <div class="card"><div class="muted">Order</div><div class="b">#ZB-1042 · Rs 1,790</div><div class="muted">Naya · Ali Kiryana</div></div>
        <div class="card"><div class="muted">Dukaan</div><div class="b">Ali Kiryana Store</div><div class="muted">KPT · approved</div></div>`],
    ],
  },
  language: {
    title: 'Urdu / English', sub: 'Abhi upar chhota "اردو" link hai. 4 naye tareeqe:',
    cols: [
      ['Abhi', 'Ab jaisa hai', 'Upar kone mein chhota "اردو" link.', img(cur.language)],
      [1, 'Upar saaf switch', 'Header mein bara switch: EN | اردو. Ek tap mein poori site badal jaye.', `<div class="top"><span>ZAHI BAZAAR</span><span style="background:#fff;border-radius:20px;padding:3px;display:flex;font-size:13px"><span style="background:${O};color:#fff;border-radius:16px;padding:3px 10px">EN</span><span style="color:${N};padding:3px 10px" class="ur">اردو</span></span></div>
        <div class="card"><div class="b">Grocery</div><div class="muted">Aata, doodh, chai</div></div><div class="card"><div class="b">Drinking Water</div></div><div class="card"><div class="b">Food</div></div>`],
      [2, 'Pehli dafa zubaan chunein', 'App pehli dafa khule to do bare button: اردو ya English. Baad mein settings se badlein.', `<div style="background:${N};height:100%;display:flex;flex-direction:column;justify-content:center;padding:20px;color:#fff;text-align:center">
        <div style="font-size:42px">🛒</div><div class="big" style="margin:8px 0 4px">ZAHI BAZAAR</div><div class="ur" style="margin-bottom:26px">زاہی بازار</div>
        <div class="btn" style="margin:8px 0;font-size:22px" ><span class="ur">اردو</span></div><div class="btn s" style="margin:8px 0;font-size:20px;background:#fff;color:${N}">English</div>
        <div class="muted" style="color:#CBD5E0;margin-top:14px">Zubaan chunein · <span class="ur">زبان منتخب کریں</span></div></div>`],
      [3, 'Dono zubaanein saath', 'Har label Urdu mein, neeche chhoti English. Kisi switch ki zaroorat nahi.', `${top('ZAHI BAZAAR')}
        ${[['گروسری', 'Grocery'], ['پینے کا پانی', 'Drinking Water'], ['کھانا', 'Food'], ['موبائل', 'Mobiles']].map(([u, e]) => `<div class="card fl"><span class="muted">${e}</span><span class="ur b" style="font-size:17px">${u}</span></div>`).join('')}
        <div class="btn"><span class="ur">آرڈر کریں</span> · Order</div>`],
      [4, 'Neeche gol button', 'Har screen par neeche kone mein gol "ا / A" button. Dabane se zubaan badle.', `${top('ZAHI BAZAAR', '🛒')}
        <div class="card"><div class="b">Grocery</div></div><div class="card"><div class="b">Drinking Water</div></div><div class="card"><div class="b">Food & Restaurants</div></div><div class="card"><div class="b">Mobiles</div></div>
        <div style="position:absolute;right:16px;bottom:18px;width:58px;height:58px;border-radius:50%;background:${O};color:#fff;display:flex;align-items:center;justify-content:center;font-size:20px;font-weight:800;box-shadow:0 4px 12px rgba(0,0,0,.25)">ا / A</div>`],
    ],
  },
};

const out = [];
for (const [key, s] of Object.entries(sheets)) {
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>${css}</style></head><body>
    <h1>${s.title}</h1><div class="sub">${s.sub}</div><div class="row">${s.cols.map((c) => col(...c)).join('')}</div></body></html>`;
  const ctx = await browser.newContext({ viewport: { width: 1640, height: 820 }, deviceScaleFactor: 1.5 });
  const page = await ctx.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const file = `sheets/zahi-bazaar-${key}.jpg`;
  await page.screenshot({ path: file, type: 'jpeg', quality: 72, fullPage: true });
  out.push(file); await ctx.close();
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
writeFileSync('sheets/done.txt', out.join('\n'));
