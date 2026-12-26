'use client';
// Thin API client. Access token is kept in memory + sessionStorage; refresh token in localStorage.
// No secret of any kind is bundled into the web app.
const BUILT = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:8787').replace(/\/$/, '');
/** On our own addresses the website and the API live together (deploy/pages-front), so the page always asks the address it stands on. */
export const API_URL = typeof window !== 'undefined' && /^(bazaar\.)?zahi\.pk$/.test(window.location.hostname) ? window.location.origin : BUILT;

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}

const store = {
  get(k: string) { if (typeof window === 'undefined') return null; return sessionStorage.getItem(k) ?? (k === 'zb_refresh' ? localStorage.getItem(k) : null); },
  set(k: string, v: string | null) {
    if (typeof window === 'undefined') return;
    if (v === null) { sessionStorage.removeItem(k); if (k === 'zb_refresh') localStorage.removeItem(k); return; }
    // "Login yaad rakhein" not ticked: the login lives in this window only and is gone when it closes
    if (k === 'zb_refresh' && sessionStorage.getItem('zb_short') !== '1') { sessionStorage.removeItem(k); localStorage.setItem(k, v); } else { sessionStorage.setItem(k, v); if (k === 'zb_refresh') localStorage.removeItem(k); }
  },
};

export function setSession(t: { accessToken: string; refreshToken: string } | null) {
  store.set('zb_access', t?.accessToken ?? null);
  store.set('zb_refresh', t?.refreshToken ?? null);
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('zb-auth'));
}
/** Called just before a login is stored. */
export function keepLogin(yes: boolean) { if (yes) sessionStorage.removeItem('zb_short'); else sessionStorage.setItem('zb_short', '1'); }
/** After MFA verification or re-authentication only the access token changes. */
export function setAccessToken(t: string) { store.set('zb_access', t); if (typeof window !== 'undefined') window.dispatchEvent(new Event('zb-auth')); }
export const isLoggedIn = () => !!(store.get('zb_access') || store.get('zb_refresh'));

export function getCity(): string | null { return typeof window === 'undefined' ? null : localStorage.getItem('zb_city'); }
export function setCity(slug: string, id?: string) {
  localStorage.setItem('zb_city', slug);
  if (id) localStorage.setItem('zb_city_id', id); else localStorage.removeItem('zb_city_id');
  window.dispatchEvent(new Event('zb-city'));
}

// ---- "something is happening" signal for the whole page (top loading line, busy buttons)
let inFlight = 0;
let lastPressed: { el: HTMLElement; at: number } | null = null;
function busyChanged() { if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('zb-busy', { detail: inFlight })); }
export const requestsInFlight = () => inFlight;
/** Remembers the button the user just pressed, so a save it starts can show "working" on that very button. */
export function notePress(el: HTMLElement) { lastPressed = { el, at: Date.now() }; }
function holdPressedButton(): (() => void) {
  const p = lastPressed;
  if (!p || Date.now() - p.at > 1500 || !p.el.isConnected) return () => {};
  lastPressed = null;
  const el = p.el as HTMLButtonElement;
  const wasDisabled = el.disabled;
  el.disabled = true; // a second tap does nothing while the first is being saved
  el.classList.add('is-busy'); el.setAttribute('aria-busy', 'true');
  let done = false;
  const release = () => { if (done) return; done = true; el.classList.remove('is-busy'); el.removeAttribute('aria-busy'); if (!wasDisabled && el.isConnected) el.disabled = false; };
  setTimeout(release, 20_000); // never leave a button stuck, even if the network hangs
  return release;
}

let refreshing: Promise<boolean> | null = null;
async function tryRefresh(): Promise<boolean> {
  const rt = store.get('zb_refresh');
  if (!rt) return false;
  refreshing ??= fetch(`${API_URL}/v1/auth/refresh`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ refreshToken: rt }),
  }).then(async (r) => {
    // only a clear no from the server ends a login; a busy server or a bad line does not
    if (r.status === 401 || r.status === 403) { await r.text().catch(() => ''); setSession(null); return false; }
    if (!r.ok) throw new ApiError(0, 'network', 'The Zahi Bazaar server is busy. Please try again.');
    setSession(await r.json()); return true;
  }).catch((e) => { throw e instanceof ApiError ? e : new ApiError(0, 'network', 'Could not reach the Zahi Bazaar server. Check your internet connection and try again.'); }).finally(() => { refreshing = null; });
  return refreshing;
}

type ApiOpts = { method?: string; body?: unknown; headers?: Record<string, string>; retry?: boolean };
/** Lists every page needs and that hardly ever change: asked once, then kept for a few minutes. Forgotten at once when the owner changes something. */
const LISTS = /^\/(cities|categories)$|^\/cities\/[^/]+\/areas$/, KEEP_MS = 5 * 60_000;
const kept = new Map<string, { at: number; v: Promise<unknown> }>();
export function forget() { kept.clear(); }
export async function api<T = any>(path: string, opts: ApiOpts = {}): Promise<T> {
  if (typeof window !== 'undefined' && !opts.method && LISTS.test(path)) {
    const key = `${path}|${getCity() ?? ''}`, k = kept.get(key);
    if (k && Date.now() - k.at < KEEP_MS) return k.v as Promise<T>;
    const v = ask<T>(path, opts); kept.set(key, { at: Date.now(), v }); v.catch(() => kept.delete(key)); return v;
  }
  return ask<T>(path, opts);
}
async function ask<T>(path: string, opts: ApiOpts): Promise<T> {
  const release = opts.retry === false ? () => {} : (opts.method && opts.method !== 'GET' ? holdPressedButton() : () => {});
  inFlight++; busyChanged();
  try { return await apiInner<T>(path, opts); } finally { inFlight--; busyChanged(); release(); }
}

async function apiInner<T>(path: string, opts: ApiOpts): Promise<T> {
  const headers: Record<string, string> = { 'x-client-platform': 'web', ...(opts.headers ?? {}) };
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  const at = store.get('zb_access');
  if (at) headers.authorization = `Bearer ${at}`;
  const city = getCity();
  if (city && !path.includes('city=')) headers['x-city'] = city;
  const cityId = typeof window === 'undefined' ? null : localStorage.getItem('zb_city_id');
  if (cityId) headers['x-city-id'] = cityId; // used by server-side feature switches
  let r: Response;
  try {
    r = await fetch(`${API_URL}/v1${path}`, { method: opts.method ?? 'GET', headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal ? AbortSignal.timeout(30_000) : undefined });
  } catch (e) {
    if ((e as Error)?.name === 'TimeoutError') throw new ApiError(0, 'timeout', 'The server took too long to answer. Please try again.');
    // the browser could not reach the server at all (no internet, blocked address); "Failed to fetch" tells nobody anything
    throw new ApiError(0, 'network', 'Could not reach the Zahi Bazaar server. Check your internet connection and try again.');
  }
  const text = await r.text();
  let json: any = {};
  try { json = text ? JSON.parse(text) : {}; } catch { json = {}; }
  // only an expired access token is refreshed; wrong passwords, MFA and re-auth prompts are shown to the user
  if (r.status === 401 && json?.error?.code === 'unauthenticated' && !path.startsWith('/auth/') && opts.retry !== false && (await tryRefresh())) {
    return apiInner<T>(path, { ...opts, retry: false });
  }
  if (!r.ok && Array.isArray(json?.errors)) throw Object.assign(new ApiError(r.status, 'rows', 'The file has mistakes. Nothing was added.'), { errors: json.errors });
  if (!r.ok) throw new ApiError(r.status, json?.error?.code ?? 'error', json?.error?.message ?? `Request failed (${r.status})`, json?.error?.details);
  return json as T;
}

/** Money is stored as integer paisa. */
export function rs(paisa: number | string | null | undefined): string {
  const n = Number(paisa ?? 0) / 100;
  return 'Rs ' + n.toLocaleString('en-PK', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}
export const mediaUrl = (key?: string | null) => (key && !key.startsWith('/') ? `${BUILT}/media/${key}` : '/brand/zahi-bazaar-logo-256.png');
export const newIdempotencyKey = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));

/** A working access token (refreshed when it has expired), or null when nobody is signed in.
 *  The Windows control room asks the open page for it, so only the page ever refreshes the session. */
export async function freshToken(): Promise<string | null> {
  const at = store.get('zb_access');
  if (at) {
    const r = await fetch(`${API_URL}/v1/auth/me`, { headers: { authorization: `Bearer ${at}` } }).catch(() => null);
    if (r?.ok) return at;
    if (r && r.status !== 401) return at; // server busy: keep the token, try again later
  }
  return (await tryRefresh().catch(() => false)) ? store.get('zb_access') : null;
}
if (typeof window !== 'undefined') (window as unknown as { zbSession?: unknown }).zbSession = { token: freshToken, api: API_URL };
