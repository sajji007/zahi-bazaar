// Web Push without any outside account: message encryption (RFC 8291, aes128gcm) and the server's own signature (VAPID, RFC 8292),
// both with the platform's WebCrypto. The browser makers' push services carry the message but cannot read it.
import { fromB64Url, toB64Url, randomBytes } from './crypto';

const te = new TextEncoder();
type Buf = Uint8Array<ArrayBuffer>;
const cat = (...a: Uint8Array[]): Buf => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const hkdf = async (salt: Buf, ikm: Buf, info: Buf, len: number): Promise<Buf> => new Uint8Array(await crypto.subtle.deriveBits(
  { name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), len * 8));

export interface VapidKeys { publicKey: string; privateJwk: JsonWebKey }
export interface Subscription { endpoint: string; p256dh: string; auth: string }

export async function makeVapidKeys(): Promise<VapidKeys> {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  return { publicKey: toB64Url(new Uint8Array(await crypto.subtle.exportKey('raw', k.publicKey) as ArrayBuffer)), privateJwk: await crypto.subtle.exportKey('jwk', k.privateKey) as JsonWebKey };
}

/** Only the push services of the browser makers. Anything else would let a stranger make our server call any address. */
const HOSTS = [/^fcm\.googleapis\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];
export function pushHostAllowed(endpoint: string, test = false): boolean {
  let u: URL; try { u = new URL(endpoint); } catch { return false; }
  if (test && u.hostname === '127.0.0.1') return true;
  return u.protocol === 'https:' && !u.port && !u.username && HOSTS.some((h) => h.test(u.hostname));
}

export async function encryptPush(sub: Subscription, text: string): Promise<Buf> {
  const ua = fromB64Url(sub.p256dh) as Buf, secret = fromB64Url(sub.auth) as Buf, salt = randomBytes(16) as Buf;
  const own = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair;
  const ownPub = new Uint8Array(await crypto.subtle.exportKey('raw', own.publicKey) as ArrayBuffer);
  const uaKey = await crypto.subtle.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey } as never, own.privateKey, 256));
  const ikm = await hkdf(secret, shared, cat(te.encode('WebPush: info\0'), ua, ownPub), 32);
  const cek = await hkdf(salt, ikm, cat(te.encode('Content-Encoding: aes128gcm\0')), 16), nonce = await hkdf(salt, ikm, cat(te.encode('Content-Encoding: nonce\0')), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), cat(te.encode(text), new Uint8Array([2]))));
  return cat(salt, new Uint8Array([0, 0, 16, 0, ownPub.length]), ownPub, body);
}

export async function vapidHeader(keys: VapidKeys, endpoint: string, contact: string): Promise<string> {
  const part = (o: unknown) => toB64Url(te.encode(JSON.stringify(o)));
  const head = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: contact })}`;
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk as never, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(head)));
  return `vapid t=${head}.${toB64Url(sig)}, k=${keys.publicKey}`;
}

/** 'gone' = that phone or browser no longer wants messages. */
export async function sendPush(keys: VapidKeys, sub: Subscription, message: unknown, contact: string): Promise<'ok' | 'gone' | 'failed'> {
  const r = await fetch(sub.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000), body: await encryptPush(sub, JSON.stringify(message)),
    headers: { authorization: await vapidHeader(keys, sub.endpoint, contact), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high' } }).catch(() => null);
  if (!r) return 'failed';
  await r.body?.cancel().catch(() => {});
  return r.ok ? 'ok' : r.status === 404 || r.status === 410 ? 'gone' : 'failed';
}
