import { fromB64Url, hmacSha256, timingSafeEqual, toB64Url } from './crypto';

const enc = new TextEncoder();
const dec = new TextDecoder();

export interface AccessClaims {
  sub: string;      // user id
  sid: string;      // session id
  mfa: boolean;     // session passed MFA
  iat: number;
  exp: number;
}

export async function signJwt(claims: Omit<AccessClaims, 'iat' | 'exp'>, secret: string, ttlSeconds: number): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const header = toB64Url(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = toB64Url(enc.encode(JSON.stringify({ ...claims, iat: now, exp: now + ttlSeconds })));
  const sig = toB64Url(await hmacSha256(secret, `${header}.${payload}`));
  return `${header}.${payload}.${sig}`;
}

export async function verifyJwt(token: string, secret: string): Promise<AccessClaims | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, s] = parts;
  try {
    const header = JSON.parse(dec.decode(fromB64Url(h)));
    if (header.alg !== 'HS256') return null;
    const expected = toB64Url(await hmacSha256(secret, `${h}.${p}`));
    if (!timingSafeEqual(expected, s)) return null;
    const claims = JSON.parse(dec.decode(fromB64Url(p))) as AccessClaims;
    if (typeof claims.exp !== 'number' || claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}
