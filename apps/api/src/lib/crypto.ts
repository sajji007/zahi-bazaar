// Crypto helpers built only on WebCrypto so they run on Cloudflare Workers and Node 20+.
const enc = new TextEncoder();
const dec = new TextDecoder();
type Bytes = Uint8Array<ArrayBuffer>;

export function toB64Url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function fromB64Url(s: string): Bytes {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function randomBytes(n: number): Bytes {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return b;
}
export function randomToken(bytes = 32): string {
  return toB64Url(randomBytes(bytes));
}
/** Uniform random numeric code (no modulo bias). */
export function randomDigits(len: number): string {
  let out = '';
  while (out.length < len) {
    const b = randomBytes(1)[0];
    if (b < 250) out += String(b % 10);
  }
  return out;
}

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const buf: Bytes = typeof data === 'string' ? enc.encode(data) : new Uint8Array(data);
  return toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)));
}

export async function hmacSha256(key: string | Uint8Array, data: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey('raw', typeof key === 'string' ? enc.encode(key) : new Uint8Array(key),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode(data)));
}

export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// ---------------------------------------------------------------- passwords
// PBKDF2-SHA256. 100k iterations is the maximum Cloudflare Workers allows (and the production value).
// The test (staging) site on the free Workers plan has a 10 ms CPU limit per request, which 100k iterations
// exceeds, so staging may set PASSWORD_HASH_ITERATIONS lower (never below 10k; ignored in production).
// Each stored hash records its own iteration count, so verification works whatever the current setting is.
const PBKDF2_MAX = 100_000;
let PBKDF2_ITER = PBKDF2_MAX;
export function configurePasswordHashing(appEnv: string, iterations?: string | number): void {
  const n = Number(iterations);
  PBKDF2_ITER = appEnv !== 'production' && Number.isInteger(n) && n >= 10_000 && n <= PBKDF2_MAX ? n : PBKDF2_MAX;
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITER }, key, 256);
  return `pbkdf2_sha256$${PBKDF2_ITER}$${toB64Url(salt)}$${toB64Url(new Uint8Array(bits))}`;
}
export async function verifyPassword(password: string, stored: string | null | undefined): Promise<boolean> {
  if (!stored) return false;
  const [alg, iterS, saltS, hashS] = stored.split('$');
  if (alg !== 'pbkdf2_sha256' || !/^\d+$/.test(iterS ?? '') || Number(iterS) < 1000) return false;
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: fromB64Url(saltS), iterations: Math.min(Number(iterS), PBKDF2_MAX) }, key, 256);
  return timingSafeEqual(toB64Url(new Uint8Array(bits)), hashS);
}

// ---------------------------------------------------------------- AES-GCM field encryption
// Key: 32 random bytes, base64url, from secret DATA_ENCRYPTION_KEY (never stored in DB).
async function aesKey(keyB64: string): Promise<CryptoKey> {
  const raw = fromB64Url(keyB64);
  if (raw.length !== 32) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes (base64url)');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}
export async function encryptField(plain: string, keyB64: string): Promise<string> {
  const iv = randomBytes(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await aesKey(keyB64), enc.encode(plain));
  return `v1.${toB64Url(iv)}.${toB64Url(new Uint8Array(ct))}`;
}
export async function decryptField(blob: string, keyB64: string): Promise<string> {
  const [v, ivS, ctS] = blob.split('.');
  if (v !== 'v1') throw new Error('unknown ciphertext version');
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromB64Url(ivS) }, await aesKey(keyB64), fromB64Url(ctS));
  return dec.decode(pt);
}

// ---------------------------------------------------------------- TOTP (RFC 6238) for admin MFA
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function base32Encode(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = '';
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}
export function base32Decode(s: string): Bytes {
  const clean = s.replace(/=+$/, '').toUpperCase();
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) {
    const i = B32.indexOf(ch); if (i < 0) throw new Error('bad base32');
    value = (value << 5) | i; bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}
export async function totpAt(secretB32: string, timeMs: number, step = 30, digits = 6): Promise<string> {
  const counter = Math.floor(timeMs / 1000 / step);
  const msg = new Uint8Array(8);
  let c = counter;
  for (let i = 7; i >= 0; i--) { msg[i] = c & 0xff; c = Math.floor(c / 256); }
  const key = await crypto.subtle.importKey('raw', base32Decode(secretB32), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, msg));
  const off = h[h.length - 1] & 0xf;
  const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
  return String(code % 10 ** digits).padStart(digits, '0');
}
export async function verifyTotp(secretB32: string, code: string, nowMs = Date.now()): Promise<boolean> {
  return (await totpStep(secretB32, code, nowMs)) !== null;
}
/** The 30-second step a code belongs to (now, one before or one after), or null. Lets a used code be refused the second time. */
export async function totpStep(secretB32: string, code: string, nowMs = Date.now()): Promise<number | null> {
  if (!/^\d{6}$/.test(code)) return null;
  for (const drift of [-1, 0, 1]) {
    const t = nowMs + drift * 30_000;
    if (timingSafeEqual(await totpAt(secretB32, t), code)) return Math.floor(t / 30_000);
  }
  return null;
}
