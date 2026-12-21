'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { mediaUrl, rs } from '@/lib/api';
import { addToCart, type CartLine } from '@/lib/cart';
import { pick, useI18n } from '@/lib/i18n';
import { Msg, useApi } from '@/components/ui';
import { useFlag } from '@/lib/flags';

type Opt = { method: CartLine['method']; charge: number; codAllowed: boolean; etaMinutes?: number; etaDays?: [number, number] };
type P = { product: Record<string, any>; variants: { id: string; sku: string; options: Record<string, string>; price: number; sale_price: number | null; available: number }[];
  media: { storage_key: string }[]; deliveryOptions: Opt[] | null; returnPolicy: { returnable: boolean; windowDays: number } };

const METHOD = { seller_delivery: 'Seller delivery', zahi_rider: 'Zahi rider', courier: 'Courier (nationwide)', pickup: 'Store pickup' } as const;

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const { t, locale } = useI18n();
  const { data, error } = useApi<P>(`/products/${slug}`);
  const reviews = useApi<{ reviews: { id: string; product_rating: number; body: string | null; reviewer: string; is_verified_purchase: boolean; image_keys: string[] }[] }>(`/products/${slug}/reviews`);
  const showReviews = useFlag('product_reviews');
  const canBuy = useFlag('show_cart_button');
  const [vi, setVi] = useState(0);
  const [qty, setQty] = useState(1);
  const [method, setMethod] = useState<Opt['method'] | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  if (error) return <Msg error={error} />;
  if (!data) return <p className="muted">{t('loading')}</p>;
  const p = data.product, v = data.variants[vi];
  const opts = data.deliveryOptions ?? [];
  const chosen = method ?? opts[0]?.method ?? null;
  const price = v ? (v.sale_price ?? v.price) : 0;
  return (
    <div className="two">
      <div>
        {data.media.length
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={mediaUrl(data.media[0]?.storage_key)} alt={p.title_en} style={{ borderRadius: 12, background: '#fff', width: '100%' }} />
          : <div className="noimgbig">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/zahi-bazaar-logo-transparent.png" alt="" />
              <span>{locale === 'ur' ? 'تصویر جلد آ رہی ہے' : 'Photo coming soon'}</span>
            </div>}
        <div className="row" style={{ marginTop: 8 }}>
          {data.media.slice(1, 6).map((m) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={m.storage_key} src={mediaUrl(m.storage_key)} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />
          ))}
        </div>
      </div>
      <div className="stack">
        <h1 style={{ margin: 0 }}>{pick(locale, p.title_en, p.title_ur)}</h1>
        <div className="muted">{t('soldBy')} <Link href={`/store/${p.store_slug}`}>{p.store_name}</Link> {p.store_verified && <span className="badge green">✓</span>} · {p.origin_city_name}</div>
        {p.storeOpen && !p.storeOpen.open && <div className="alert err">🔴 {p.store_name} abhi band hai{p.storeOpen.opensText ? ` · khulegi: ${p.storeOpen.opensText}` : ''}. Tab order karein.</div>}
        <div className="price" style={{ fontSize: 24 }}>{rs(price)} {v?.sale_price != null && <span className="strike">{rs(v.price)}</span>}</div>
        {data.variants.length > 1 && (
          <div><label>Option</label>
            <select value={vi} onChange={(e) => setVi(Number(e.target.value))}>
              {data.variants.map((x, i) => <option key={x.id} value={i}>{Object.values(x.options ?? {}).join(' / ') || x.sku}</option>)}
            </select></div>
        )}
        <div>
          <b>{t('delivery')}</b>
          {opts.length === 0 && <p className="alert info">{locale === 'ur' ? 'یہ چیز آپ کے منتخب شہر میں ڈیلیور نہیں ہو سکتی۔' : 'This item cannot be delivered to your selected city.'}</p>}
          {opts.map((o) => (
            <label key={o.method} style={{ fontWeight: 400, display: 'flex', gap: 8, alignItems: 'center' }}>
              <input type="radio" name="m" checked={chosen === o.method} onChange={() => setMethod(o.method)} />
              {METHOD[o.method]} · {o.charge ? rs(o.charge) : 'Free'}
              {o.etaMinutes ? ` · about ${o.etaMinutes < 60 ? `${o.etaMinutes} min` : o.etaMinutes < 1440 ? `${Math.round(o.etaMinutes / 30) / 2} hours` : `${Math.round(o.etaMinutes / 1440)} days`}` : o.etaDays ? ` · ${o.etaDays[0]}–${o.etaDays[1]} days` : ''}
              {!o.codAllowed && <span className="badge gray">No COD</span>}
            </label>
          ))}
          {opts.length > 0 && !opts.some((o) => o.method !== 'pickup') && (
            <p className="muted" style={{ margin: '6px 0 0' }}>{locale === 'ur'
              ? 'گھر پر ڈیلیوری کے اختیارات آپ کے پتے کے علاقے سے طے ہوتے ہیں۔ چیک آؤٹ پر پتہ دینے کے بعد نظر آئیں گے۔'
              : 'Home delivery depends on your area. You will see it at checkout after you add your address.'}</p>
          )}
        </div>
        {canBuy && <div className="row">
          <input type="number" min={1} max={Math.max(1, v?.available ?? 1)} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value)))} style={{ width: 80 }} />
          <button className="btn" disabled={!v || v.available < 1 || !chosen}
            onClick={() => { addToCart({ variantId: v.id, qty, method: chosen!, title: p.title_en, slug: p.slug, unitPrice: price, storeName: p.store_name, options: v.options });
              setOk(locale === 'ur' ? 'کارٹ میں شامل ہو گیا' : 'Added to cart'); }}>
            {v && v.available > 0 ? t('addToCart') : t('outOfStock')}
          </button>
          <Link href="/cart">{t('cart')} →</Link>
        </div>}
        <Msg ok={ok} />
        <p className="muted">{data.returnPolicy.returnable ? `Returns accepted within ${data.returnPolicy.windowDays} days of delivery (see policy).` : 'This item is not returnable.'}</p>
        {p.description_en && <div className="card"><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{pick(locale, p.description_en, p.description_ur)}</p></div>}
        {showReviews && <div>
          <h3>Reviews</h3>
          {reviews.data?.reviews.length ? reviews.data.reviews.map((r) => (
            <div key={r.id} className="card" style={{ marginBottom: 8 }}>{'★'.repeat(r.product_rating)} <b>{r.reviewer}</b> {r.is_verified_purchase && <span className="badge green">Verified purchase</span>}<div>{r.body}</div>
              {r.image_keys?.length > 0 && <div className="row" style={{ gap: 6, marginTop: 6 }}>{r.image_keys.map((k) => <a key={k} href={mediaUrl(k)} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(k)} alt="Customer photo" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }} /></a>)}</div>}</div>
          )) : <p className="muted">No reviews yet.</p>}
        </div>}
      </div>
    </div>
  );
}
