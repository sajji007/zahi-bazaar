// Pure logic: money, commission maths, order state machine, delivery codes, crypto, secret guard, CSV safety.
import { describe, expect, it } from 'vitest';
import { allocate, percentOf, rs } from '../src/lib/money';
import { commissionAmount } from '../src/services/commission';
import { canTransition, deliveryCode } from '../src/services/orders';
import { assertNoSecrets, diffKeys } from '../src/services/config';
import { configurePasswordHashing, decryptField, encryptField, hashPassword, verifyPassword, totpAt, verifyTotp, base32Encode, randomBytes, toB64Url } from '../src/lib/crypto';
import { csv } from '../src/lib/csv';
import { z } from 'zod';
import { patchOf } from '../src/modules/util';
import { dbBusy, readAgainWhenBusy, zodMessage } from '../src/middleware';
import { signJwt, verifyJwt } from '../src/lib/jwt';

describe('money (integer paisa only)', () => {
  it('percentages round half-up without floating point', () => {
    expect(percentOf(rs(1000), 500)).toBe(5000);
    expect(percentOf(333, 500)).toBe(17);
    expect(() => percentOf(10.5, 500)).toThrow();
  });
  it('allocation always sums exactly to the total', () => {
    const parts = allocate(1000, [1, 1, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000);
  });
});

describe('commission', () => {
  const pct = { ruleId: 'r', calcType: 'percentage' as const, rateBps: 500, fixedAmount: 0, includeShipping: false };
  it('excludes shipping unless the rule includes it', () => {
    expect(commissionAmount(pct, 100_000, 1, 15_000)).toBe(5_000);
    expect(commissionAmount({ ...pct, includeShipping: true }, 100_000, 1, 15_000)).toBe(5_750);
  });
  it('never exceeds the value it is charged on', () => {
    expect(commissionAmount({ ...pct, calcType: 'fixed', fixedAmount: 50_000 }, 10_000, 1)).toBe(10_000);
  });
});

describe('order state machine', () => {
  it('allows only valid transitions per delivery method', () => {
    expect(canTransition('pending', 'confirmed', 'seller_delivery')).toBe(true);
    expect(canTransition('pending', 'delivered', 'seller_delivery')).toBe(false);
    expect(canTransition('preparing', 'ready_for_pickup', 'seller_delivery')).toBe(false);
    expect(canTransition('preparing', 'ready_for_pickup', 'pickup')).toBe(true);
    expect(canTransition('preparing', 'shipped', 'courier')).toBe(true);
    expect(canTransition('refunded', 'completed', 'courier')).toBe(false);
  });
  it('delivery and pickup codes are stable, different and secret-bound', async () => {
    const a = await deliveryCode('s1', 'so-1', 'delivery');
    expect(a).toBe(await deliveryCode('s1', 'so-1', 'delivery'));
    expect(a).not.toBe(await deliveryCode('s1', 'so-1', 'pickup'));
    expect(a).not.toBe(await deliveryCode('s2', 'so-1', 'delivery'));
  });
});

describe('security helpers', () => {
  it('hashes passwords and rejects wrong ones', async () => {
    const h = await hashPassword('Strong#Pass123');
    expect(await verifyPassword('Strong#Pass123', h)).toBe(true);
    expect(await verifyPassword('wrong', h)).toBe(false);
  });
  it('lets only non-production sites lower the password hashing cost, never below 10k', async () => {
    configurePasswordHashing('staging', '20000');
    const staging = await hashPassword('Strong#Pass123');
    expect(staging.split('$')[1]).toBe('20000');
    configurePasswordHashing('production', '20000');
    expect((await hashPassword('Strong#Pass123')).split('$')[1]).toBe('100000');
    configurePasswordHashing('staging', '500');
    expect((await hashPassword('Strong#Pass123')).split('$')[1]).toBe('100000');
    configurePasswordHashing('production');
    expect(await verifyPassword('Strong#Pass123', staging)).toBe(true);   // old hashes keep working
    expect(await verifyPassword('Strong#Pass123', staging.replace('$20000$', '$abc$'))).toBe(false);
  });
  it('encrypts fields with AES-GCM and detects tampering', async () => {
    const key = toB64Url(randomBytes(32));
    const enc = await encryptField('PK36SCBL0000001123456702', key);
    expect(enc).not.toContain('PK36');
    expect(await decryptField(enc, key)).toBe('PK36SCBL0000001123456702');
    const at = enc.length - 6;   // always a real change, whatever stood there
    await expect(decryptField(enc.slice(0, at) + (enc[at] === 'A' ? 'B' : 'A') + enc.slice(at + 1), key)).rejects.toThrow();
  });
  it('TOTP codes verify within one step only', async () => {
    const secret = base32Encode(randomBytes(20));
    const now = Date.now();
    expect(await verifyTotp(secret, await totpAt(secret, now), now)).toBe(true);
    expect(await verifyTotp(secret, await totpAt(secret, now - 120_000), now)).toBe(false);
  });
  it('JWTs are rejected when tampered or signed with another secret', async () => {
    const t = await signJwt({ sub: 'u', sid: 's', mfa: false }, 'k'.repeat(40), 60);
    expect(await verifyJwt(t, 'k'.repeat(40))).toBeTruthy();
    expect(await verifyJwt(t, 'x'.repeat(40))).toBeNull();
    expect(await verifyJwt(t.slice(0, -3) + 'abc', 'k'.repeat(40))).toBeNull();
  });
  it('settings and config refuse anything that looks like a secret', () => {
    expect(() => assertNoSecrets({ header: { logo: 'x' } })).not.toThrow();
    expect(() => assertNoSecrets({ smtp: { password: 'x' } })).toThrow();
    expect(() => assertNoSecrets({ serviceRoleKey: 'x', service_role: 'y' })).toThrow();
  });
  it('preview lists exactly the changed fields', () => {
    expect(diffKeys({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 } })).toEqual(['b.c']);
  });
  it('CSV export neutralises spreadsheet formulas', () => {
    const out = csv([{ name: '=HYPERLINK("http://evil")', note: 'a,b' }]);
    expect(out).toContain(`"'=HYPERLINK(""http://evil"")"`);
    expect(out).toContain('"a,b"');
  });
});

describe('a busy database', () => {
  it('is told apart from a real mistake', () => {
    expect(dbBusy(new Error('(EMAXCONNSESSION) max clients reached in session mode'))).toBe(true);
    expect(dbBusy(Object.assign(new Error('write CONNECTION_CLOSED x'), { code: 'CONNECTION_CLOSED' }))).toBe(true);
    expect(dbBusy(Object.assign(new Error('column does not exist'), { code: '42703' }))).toBe(false);
  });
  it('is asked again for reading, never for a change', async () => {
    const busy = () => new Response('', { status: 503, headers: { 'x-db-busy': '1' } }), no = async () => {};
    let n = 0; expect((await readAgainWhenBusy('GET', async () => (++n < 3 ? busy() : new Response('ok')), no)).status).toBe(200); expect(n).toBe(3);
    n = 0; expect((await readAgainWhenBusy('GET', async () => { n++; return busy(); }, no)).status).toBe(503); expect(n).toBe(3);
    n = 0; expect((await readAgainWhenBusy('POST', async () => { n++; return busy(); }, no)).status).toBe(503); expect(n).toBe(1);
  });
});
describe('partial updates', () => {
  it('a field that was not sent stays untouched (no default sneaks in), and unknown fields are refused where the full form refuses them', () => {
    const full = z.object({ name: z.string().min(2), active: z.boolean().default(true), tags: z.array(z.string()).default([]) }).strict();
    expect(patchOf(full).parse({})).toEqual({});
    expect(patchOf(full).parse({ active: false })).toEqual({ active: false });
    expect(() => patchOf(full).parse({ x: 1 })).toThrow();
  });
  it('explains mistakes in plain words', () => {
    const r = z.object({ titleEn: z.string().min(3), price: z.number() }).safeParse({ titleEn: 'a' });
    expect(zodMessage(r.error!)).toBe('Title (English) must be at least 3 characters. Price is required');
  });
});
