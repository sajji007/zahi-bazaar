import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setup, sellerWithProduct, type Harness } from './helpers';
import { sniff } from '../src/modules/media';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 1, 2, 3]);
const PDF = new TextEncoder().encode('%PDF-1.4\n%fake test document\n');
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

let h: Harness;
beforeAll(async () => { h = await setup('media'); });
afterAll(async () => { await h?.close(); });

async function upload(token: string, qs: string, bytes: Uint8Array) {
  const res = await h.app.request(`/v1/media/upload?${qs}`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/octet-stream' }, body: bytes as unknown as BodyInit });
  return { status: res.status, json: await res.json() as any };
}

describe('secure uploads', () => {
  it('detects file type from content, not name', () => {
    expect(sniff(PNG, false)?.mime).toBe('image/png');
    expect(sniff(PDF, false)).toBeNull();
    expect(sniff(PDF, true)?.mime).toBe('application/pdf');
    expect(sniff(SVG, true)).toBeNull();
  });

  it('seller uploads a product image, links it, and it is publicly served; others are refused', async () => {
    const admin = await h.user({ name: 'Admin', roles: [{ role: 'super_admin' }] });
    const s = await sellerWithProduct(h, admin);
    const up = await upload(s.owner.token, `purpose=product&sellerId=${s.sellerId}`, PNG);
    expect(up.status).toBe(201);
    expect(up.json.key).toMatch(new RegExp(`^public/sellers/${s.sellerId}/product/`));
    const again = await upload(s.owner.token, `purpose=product&sellerId=${s.sellerId}`, PNG);
    expect(again.json.deduplicated).toBe(true);
    const link = await h.call('POST', `/v1/seller/${s.sellerId}/products/${s.productId}/media`, { token: s.owner.token, body: { mediaId: up.json.id } });
    expect(link.status).toBe(201);
    const pub = await h.app.request(`/media/${up.json.key}`);
    expect(pub.status).toBe(200);
    expect(pub.headers.get('content-type')).toBe('image/png');
    // product page now lists the image
    const p = await h.call('GET', `/v1/products/${s.productSlug}`);
    expect(p.json.media[0].storage_key).toBe(up.json.key);

    const stranger = await h.user({ name: 'Stranger' });
    expect((await upload(stranger.token, `purpose=product&sellerId=${s.sellerId}`, PNG)).status).toBe(403);
    expect((await upload(s.owner.token, `purpose=product&sellerId=${s.sellerId}`, SVG)).status).toBe(422);
    expect((await upload(s.owner.token, `purpose=product&sellerId=${s.sellerId}`, PDF)).status).toBe(422);
    expect((await upload(s.owner.token, `purpose=banner`, PNG)).status).toBe(403);
    const big = new Uint8Array(6 << 20); big.set(PNG);
    expect((await upload(s.owner.token, `purpose=product&sellerId=${s.sellerId}`, big)).status).toBe(413);
    // path traversal / private keys are never served publicly
    expect((await h.app.request('/media/private/sellers/x/docs/a.pdf')).status).toBe(404);
    expect((await h.app.request('/media/public/../private/a.png')).status).toBe(404);
  });

  it('seller documents stay private: owner and seller reviewers can read, others cannot', async () => {
    const admin = await h.user({ name: 'Admin2', roles: [{ role: 'super_admin' }] });
    const s = await sellerWithProduct(h, admin);
    const up = await upload(s.owner.token, `purpose=seller_document&sellerId=${s.sellerId}`, PDF);
    expect(up.status).toBe(201);
    expect(up.json.key).toMatch(/^private\/sellers\//);
    const doc = await h.call('POST', `/v1/seller/${s.sellerId}/documents`, { token: s.owner.token, body: { docType: 'ntn', storageKey: up.json.key } });
    expect(doc.status).toBe(201);
    const read = (token?: string) => h.app.request(`/v1/media/private?key=${encodeURIComponent(up.json.key)}`,
      { headers: token ? { authorization: `Bearer ${token}` } : {} });
    expect((await read(s.owner.token)).status).toBe(200);
    expect((await read(admin.token)).status).toBe(200);
    const other = await h.user({ name: 'Other' });
    expect((await read(other.token)).status).toBe(403);
    expect((await read()).status).toBe(401);
    expect((await h.app.request(`/media/${up.json.key}`)).status).toBe(404);
  });

  it('reports storage as not configured instead of pretending', async () => {
    const admin = await h.user({ name: 'Admin3', roles: [{ role: 'super_admin' }] });
    const s = await sellerWithProduct(h, admin);
    const saved = h.env.MEDIA_PUBLIC; h.env.MEDIA_PUBLIC = undefined;
    try {
      const r = await upload(s.owner.token, `purpose=product&sellerId=${s.sellerId}`, PNG);
      expect(r.status).toBe(503);
      expect(r.json.error.code).toBe('storage_unavailable');
    } finally { h.env.MEDIA_PUBLIC = saved; }
  });
});
