// Small Cloudflare Pages front for the own addresses (bazaar.zahi.pk, bazaar-api.zahi.pk).
// - TARGET: the Worker this address belongs to (website or API). API (optional): the API Worker, so the website
//   address also serves /v1/... and /media/... .
// - Public shop data that is the same for every visitor (cities, categories, home page, search, product and shop
//   pages) is kept in Cloudflare's cache near the visitor for 30 seconds, so repeat visits and button presses that
//   reload it do not wait for the database. Nothing personal is cached: carts, orders, accounts, seller and admin
//   pages always go to the server.
const PUBLIC_GET = [
  /^\/v1\/(cities|categories|flags|config|home|branding|search|seo)$/,
  /^\/v1\/cities\/[^/]+\/areas$/,
  /^\/v1\/products\/[^/]+(\/reviews)?$/,
  /^\/v1\/stores\/[^/]+$/,
  /^\/v1\/(pages|legal)\/[^/]+$/,
];
const TTL = 30;
// Photos never change once uploaded (a new photo gets a new name), so they are kept a full day near the visitor.
const MEDIA = /^\/media\/public\/[a-z0-9_/-]+\.(jpg|png|webp)$/;
const MEDIA_TTL = 86400;

async function cached(request, target, ctx, ttl = TTL) {
  const url = new URL(request.url);
  const key = new URL(url);
  key.searchParams.set('__city', request.headers.get('x-city') || request.headers.get('x-city-id') || '');
  key.searchParams.set('__pf', request.headers.get('x-client-platform') || '');
  key.searchParams.set('__o', request.headers.get('origin') || '');
  const cacheKey = new Request(key.toString(), { method: 'GET' });
  const cache = caches.default;
  const hit = await cache.match(cacheKey).catch(() => undefined);
  if (hit) {
    const r = new Response(hit.body, hit);
    r.headers.set('Cache-Control', ttl === TTL ? 'no-store' : `public, max-age=${ttl}`);
    r.headers.set('X-Edge-Cache', 'HIT');
    return r;
  }
  const res = await target.fetch(request);
  if (res.status === 200 && !res.headers.has('Set-Cookie')) {
    const copy = new Response(res.clone().body, res);
    copy.headers.set('Cache-Control', `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(cacheKey, copy).catch(() => {}));
  }
  const out = new Response(res.body, res);
  out.headers.set('X-Edge-Cache', 'MISS');
  return out;
}

// zahi.pk is the bazaar's main address since December 2026. MAIN is set once it is in use.
// - Pages of the earlier website that used to be there are gone (410), so Google drops them: only Zahi Bazaar shows for zahi.pk
//   (owner's wish, 30 Dec 2026). Programs and files (not a page opened in a browser) are still led to tech.zahi.pk.
// - bazaar.zahi.pk leads people's browsers to the main address; our apps (also the Windows one) and every API call are served there as before.
const TECH = /^\/(products|pricing|downloads|industries|services|updates|about|contact|assets)(\/|$)/;
const GONE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Page not here any more | Zahi Bazaar</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:18px/1.5 system-ui,sans-serif;background:#fff;color:#14121F;text-align:center}a{display:inline-block;margin-top:12px;padding:12px 24px;border-radius:12px;background:#E87918;color:#14121F;font-weight:700;text-decoration:none}</style></head>
<body><main><img src="/brand/zahi-bazaar-logo-256.png" alt="Zahi Bazaar" width="120" height="120"><h1>This page is not here any more</h1><p lang="ur" dir="rtl">یہ صفحہ اب یہاں نہیں ہے</p><a href="/">Go to Zahi Bazaar</a></main></body></html>`;
export function elsewhere(request, main) {
  const u = new URL(request.url), to = (host, code) => new Response(null, { status: code, headers: { location: `https://${host}${u.pathname}${u.search}` } });
  if (u.hostname === 'www.zahi.pk') return to('zahi.pk', 301);
  if (u.hostname === 'zahi.pk') {
    if (!TECH.test(u.pathname)) return null;
    const page = ['GET', 'HEAD'].includes(request.method) && !/^\/assets\/|\.[a-z0-9]+$/i.test(u.pathname) && /text\/html/.test(request.headers.get('accept') || '');
    return page ? new Response(request.method === 'HEAD' ? null : GONE, { status: 410, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' } }) : to('tech.zahi.pk', 302);
  }
  if (!main || u.hostname !== 'bazaar.zahi.pk' || request.method !== 'GET') return null;
  if (/^\/(v1|media|_next|api-health)(\/|$)/.test(u.pathname) || /\.[a-z0-9]+$/i.test(u.pathname)) return null;
  if (!(request.headers.get('accept') || '').includes('text/html') || /ZahiBazaar|Electron/.test(request.headers.get('user-agent') || '')) return null;
  return to(main, 302);
}

export default {
  fetch(request, env, ctx) {
    const away = env.API && elsewhere(request, env.MAIN);
    if (away) return away;
    const p = new URL(request.url).pathname;
    const api = env.API ?? env.TARGET;
    const isApi = !env.API || p === '/v1' || p.startsWith('/v1/') || p.startsWith('/media/') || p === '/api-health';
    if (env.API && p === '/api-health') return env.API.fetch(new Request(new URL('/health', request.url), request));
    if (!isApi) return env.TARGET.fetch(request);
    // the API-only address (bazaar-api.zahi.pk) has no API binding: TARGET is the API itself
    if (request.method === 'GET' && PUBLIC_GET.some((r) => r.test(p))) return cached(request, api, ctx);
    if (request.method === 'GET' && MEDIA.test(p)) return cached(request, api, ctx, MEDIA_TTL);
    return api.fetch(request);
  },
};
