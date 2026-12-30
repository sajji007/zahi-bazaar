'use client';
import Link from '@/components/Link';
import { useParams, useRouter } from 'next/navigation';
import { BulkAsk, Checked, Countdown, CouponRow, DealBox, Marks, RemindButton, SpecTable, useMine, when, type About, type Coupon, type Deal } from '@/components/Offers';
import { useEffect, useRef, useState } from 'react';
import { mediaUrl, rs } from '@/lib/api';
import { addToCart, type CartLine } from '@/lib/cart';
import { pick, useI18n } from '@/lib/i18n';
import { Grid, Msg, useApi, type Card } from '@/components/ui';
import { Icon } from '@/components/icons';
import { CompareButton, ReviewReport, StockAlert } from '@/components/Care';
import { Heart } from '@/components/Heart';
import { rememberViewed } from '@/lib/recent';
import { useFlag, useFlagOn } from '@/lib/flags';
import { useArea } from '@/lib/place';
import { etaText, methodText } from '@/lib/labels';

type Opt = { method: CartLine['method']; charge: number; codAllowed: boolean; etaMinutes?: number; etaDays?: [number, number]; freeAbove?: number | null };
type P = { flashEndsAt?: string | null; product: Record<string, any>; variants: { id: string; sku: string; options: Record<string, string>; price: number; sale_price: number | null; available: number }[];
  media: { storage_key: string }[]; deliveryOptions: Opt[] | null; returnPolicy: { returnable: boolean; windowDays: number; promise?: boolean };
  about?: About; comingSale?: { starts_at: string; price: number } | null; coupons?: Coupon[]; deals?: Deal[] };

export default function ProductPage() {
  const { slug } = useParams<{ slug: string }>();
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const { area, areas, choose, ready } = useArea();
  const { data, error } = useApi<P>(ready ? `/products/${slug}${area ? `?area=${area.id}` : ''}` : null);
  const mine = useMine(data ? `product=${data.product.id}` : null);
  const reviews = useApi<{ reviews: { id: string; product_rating: number; body: string | null; reviewer: string; is_verified_purchase: boolean; image_keys: string[]; seller_response: string | null }[] }>(`/products/${slug}/reviews`);
  const showReviews = useFlag('product_reviews');
  const canBuy = useFlag('show_cart_button');
  const chat = useFlagOn('chat'), replies = useFlagOn('review_reply_shown');
  const [vi, setVi] = useState(0);
  const [qty, setQty] = useState(1);
  const [pic, setPic] = useState(0), gal = useRef<HTMLDivElement>(null), router = useRouter();
  const [method, setMethod] = useState<Opt['method'] | null>(null);
  const [added, setAdded] = useState(false);
  useEffect(() => { setMethod(null); }, [area?.id]);
  useEffect(() => { const n = Number(new URLSearchParams(location.search).get('qty')); if (n > 1 && n <= 1000) setQty(n); }, []);   // from an agreed price for many pieces
  useEffect(() => { const v = data?.variants[0]; if (data && v) rememberViewed({ id: data.product.id, slug: data.product.slug, title_en: data.product.title_en, title_ur: data.product.title_ur, price: Number(v.sale_price ?? v.price), list_price: Number(v.price), image_key: data.media[0]?.storage_key, store_name: data.product.store_name }); }, [data]);
  if (error) return <Msg error={error} />;
  if (!data) return <p className="muted">{t('loading')}</p>;
  const p = data.product, v = data.variants[vi];
  const opts = data.deliveryOptions ?? [];
  const chosen = opts.some((o) => o.method === method) ? method : opts[0]?.method ?? null;
  const price = v ? Number(v.sale_price ?? v.price) : 0;
  const closed = p.storeOpen && !p.storeOpen.open;
  const max = Math.max(1, Math.min(1000, Number(v?.available ?? 1)));
  const home = opts.some((o) => o.method !== 'pickup');
  const canAdd = !!v && v.available > 0 && !closed && (!!chosen || (!area && areas.length > 0));
  const line = (): CartLine => ({ variantId: v.id, qty: Math.min(qty, max), method: chosen ?? 'seller_delivery', title: p.title_en, titleUr: p.title_ur, slug: p.slug, unitPrice: price, storeName: p.store_name, storeSlug: p.store_slug, image: data.media[0]?.storage_key ?? null, options: v.options });
  return (
    <><div className="pdp">
      <div className="pdp-pics">
        {data.media.length
          // eslint-disable-next-line @next/next/no-img-element
          ? <div className="gal" ref={gal} onScroll={(e) => { const b = e.currentTarget; setPic(Math.round(Math.abs(b.scrollLeft) / b.clientWidth)); }}>{data.media.map((m, i) => <img key={m.storage_key} className="pdp-main" src={mediaUrl(m.storage_key)} alt={i ? '' : p.title_en} loading={i ? 'lazy' : undefined} />)}</div>
          : <div className="noimgbig">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/zahi-bazaar-logo-transparent.png" alt="" />
              <span>{ur ? 'تصویر جلد آ رہی ہے' : 'Photo coming soon'}</span>
            </div>}
        {data.media.length > 1 && <span className="galn" dir="ltr">{pic + 1}/{data.media.length}</span>}
        {data.media.length > 1 && <div className="pdp-thumbs">{data.media.slice(0, 6).map((m, i) => (
          <button key={m.storage_key} type="button" className={i === pic ? 'on' : ''} onClick={() => { const el = gal.current?.children[i] as HTMLElement | undefined; if (gal.current && el) gal.current.scrollTo({ left: el.offsetLeft - gal.current.offsetLeft, behavior: 'smooth' }); }} aria-label={`Photo ${i + 1}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={mediaUrl(m.storage_key)} alt="" /></button>))}</div>}
      </div>
      <div className="stack">
        <div>
          <div className="pdp-price">{rs(price)} {v?.sale_price != null && Number(v.sale_price) < Number(v.price) && <><span className="strike">{rs(v.price)}</span> <span className="offtag">−{Math.round((1 - price / Number(v.price)) * 100)}%</span></>}</div>
          <h1>{pick(locale, p.title_en, p.title_ur)}</h1>
          <div className="row between pmeta big"><span>{Number(p.rating_count) > 0 ? <><i className="stars">★</i> {Number(p.rating_avg).toFixed(1)} · {p.rating_count} {ur ? 'رائے' : 'reviews'}</> : (ur ? 'ابھی کوئی رائے نہیں' : 'No reviews yet')}{Number(p.sold_count) > 0 && <> · {p.sold_count} {ur ? 'فروخت' : 'sold'}</>}</span><Heart productId={p.id} back={`/p/${slug}`} /></div>
          <Marks about={data.about} promise={data.returnPolicy.promise} days={data.returnPolicy.windowDays} />
        </div>
        <CouponRow coupons={data.coupons} back={`/p/${slug}`} mine={mine} />
        <Link href={`/store/${p.store_slug}`} className="card shopline"><span className="shoplogo">{String(p.store_name).replace(/^Demo\s+/i, '').slice(0, 1).toUpperCase()}</span><span><b>{p.store_name} <Checked on={p.store_verified} /></b><small>{p.origin_city_name}</small></span><span className="btn ghost sm">{ur ? 'دکان دیکھیں' : 'Visit shop'}</span></Link>
        {chat && <Link className="btn ghost askshop" href={`/chat?shop=${encodeURIComponent(p.store_slug)}&p=${encodeURIComponent(p.slug)}&t=${encodeURIComponent(pick(locale, p.title_en, p.title_ur))}`}><Icon name="chat" size={20} /> {ur ? 'دکان سے پوچھیں' : 'Ask the shop'}</Link>}
        {data.comingSale && <div className="card comingbox"><span><small>{ur ? 'سیل شروع ہوگی' : 'Sale starts'} {when(data.comingSale.starts_at, ur)}</small><b>{rs(data.comingSale.price)}</b></span><Countdown until={data.comingSale.starts_at} ur={ur} /><RemindButton productId={p.id} on={!!mine?.reminded} back={`/p/${slug}`} /></div>}
        {data.deals?.map((d) => <DealBox key={d.id} d={d} here={slug} />)}
        {data.flashEndsAt && <div className="alert info">{ur ? 'فلیش سیل: یہ قیمت' : 'Flash sale: this price until'} {new Date(data.flashEndsAt).toLocaleString(ur ? 'ur-PK' : 'en-PK', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}{ur ? ' تک' : ''}</div>}
        {closed && <div className="alert err">{ur ? `${p.store_name} ابھی بند ہے` : `${p.store_name} is closed right now`}{p.storeOpen.opensText ? ` · ${ur ? 'کھلنے کا وقت' : 'opens'}: ${p.storeOpen.opensText}` : ''}</div>}
        {data.variants.length > 1 && (
          <div className="chips" role="group" aria-label={ur ? 'قسم' : 'Option'}>{data.variants.map((x, i) => (
            <button type="button" key={x.id} className={`chip${i === vi ? ' on' : ''}`} onClick={() => { setVi(i); setQty(1); }}>{Object.values(x.options ?? {}).join(' / ') || x.sku}</button>))}</div>
        )}
        <div className="card dl">
          <h2>{ur ? 'سامان کیسے ملے گا؟' : 'How you get it'}</h2>
          {areas.length > 0 && <label className="dl-area">{ur ? 'آپ کا علاقہ' : 'Your area'}
            <select value={area?.id ?? ''} onChange={(e) => choose(e.target.value)}>
              <option value="">{ur ? 'علاقہ چنیں' : 'Choose your area'}</option>
              {areas.map((a) => <option key={a.id} value={a.id}>{pick(locale, a.name_en, a.name_ur)}</option>)}
            </select></label>}
          {!area && areas.length > 0 && !home && <p className="muted">{ur ? 'گھر پر ڈیلیوری دیکھنے کے لیے اپنا علاقہ چنیں۔' : 'Choose your area to see home delivery and its charge.'}</p>}
          {area && !home && <p className="muted">{ur ? 'یہ دکان ابھی اس علاقے میں گھر پر ڈیلیوری نہیں کرتی۔' : 'This shop does not deliver to this area yet.'}</p>}
          {opts.map((o) => (
            <label key={o.method} className={`dl-opt${chosen === o.method ? ' on' : ''}`}>
              <input type="radio" name="m" checked={chosen === o.method} onChange={() => setMethod(o.method)} />
              <Icon name={o.method === 'pickup' ? 'shop' : 'truck'} />
              <span><b>{methodText(o.method, ur)}</b><small>{[etaText(o, ur), o.method === 'pickup' ? (p.pickup_address ?? '') : o.freeAbove ? (ur ? `${rs(o.freeAbove)} سے اوپر مفت` : `free above ${rs(o.freeAbove)}`) : ''].filter(Boolean).join(' · ')}</small></span>
              <b>{o.charge ? rs(o.charge) : (ur ? 'مفت' : 'Free')}</b>
            </label>
          ))}
          {opts.length === 0 && (area || !areas.length) && <p className="alert info">{ur ? 'یہ چیز آپ کے شہر میں ابھی نہیں مل سکتی۔' : 'This item is not available in your city yet.'}</p>}
        </div>
        <CompareButton slug={slug} />
        <BulkAsk productId={p.id} slug={slug} />
        <SpecTable about={data.about} />
        {p.description_en && <div className="card"><h2>{ur ? 'تفصیل' : 'About this item'}</h2><p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>{pick(locale, p.description_en, p.description_ur)}</p></div>}
        <p className="muted">{data.returnPolicy.returnable ? (ur ? `ڈیلیوری کے ${data.returnPolicy.windowDays} دن کے اندر واپسی ہو سکتی ہے۔` : `Can be returned within ${data.returnPolicy.windowDays} days of delivery.`) : (ur ? 'یہ چیز واپس نہیں ہوتی۔' : 'This item cannot be returned.')}</p>
        {showReviews && <div>
          <h2>{ur ? 'خریداروں کی رائے' : 'Reviews'}</h2>
          {reviews.data?.reviews.length ? reviews.data.reviews.map((r) => (
            <div key={r.id} className="card" style={{ marginBottom: 8 }}><span className="stars" aria-label={`${r.product_rating} / 5`}>{'★'.repeat(r.product_rating)}</span> <b>{r.reviewer}</b> {r.is_verified_purchase && <span className="badge green">{ur ? 'خرید چکے ہیں' : 'Bought this'}</span>}<div>{r.body}</div>
              {r.image_keys?.length > 0 && <div className="row" style={{ gap: 6, marginTop: 6 }}>{r.image_keys.map((k) => <a key={k} href={mediaUrl(k)} target="_blank" rel="noopener noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}<img src={mediaUrl(k)} alt="Customer photo" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 8 }} /></a>)}</div>}
              {replies && r.seller_response && <div className="shopsays"><b>{ur ? 'دکان کا جواب' : 'Answer of the shop'}</b><div dir="auto">{r.seller_response}</div></div>}<ReviewReport id={r.id} back={`/p/${slug}`} /></div>
          )) : <p className="muted">{ur ? 'ابھی کسی نے رائے نہیں دی۔' : 'No reviews yet.'}</p>}
        </div>}
      </div>
      {canBuy && <div className="buybar"><div className="container">
        {v && v.available <= 0 ? <StockAlert variantId={v.id} waiting={!!mine?.waiting?.includes(v.id)} back={`/p/${slug}`} /> : null}
        {added ? <><span role="status" className="added"><Icon name="check" /> {ur ? 'کارٹ میں شامل ہو گیا' : 'Added to cart'}</span><Link className="btn big" href="/cart">{ur ? 'کارٹ دیکھیں' : 'Go to cart'}</Link></> : <>
          {v && v.available > 0 && <div className="stepper" role="group" aria-label={ur ? 'تعداد' : 'Quantity'}>
            <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label={ur ? 'ایک کم' : 'One less'}>−</button><span>{qty}</span>
            <button type="button" onClick={() => setQty((q) => Math.min(max, q + 1))} aria-label={ur ? 'ایک اور' : 'One more'}>+</button></div>}
          {v && v.available > 0 && <button className="btn big buynow" disabled={!canAdd} onClick={() => { addToCart(line()); router.push('/cart'); }}>{ur ? 'ابھی خریدیں' : 'Buy now'}</button>}
          <button className="btn big" disabled={!canAdd}
            onClick={() => { addToCart(line()); setAdded(true); setTimeout(() => setAdded(false), 4000); }}>
            {v && v.available > 0 ? <>{t('addToCart')}{qty > 1 && ` · ${rs(price * qty)}`}</> : t('outOfStock')}</button></>}
      </div></div>}
    </div>
    <More slug={slug} title={ur ? 'اس جیسی اور چیزیں' : 'More like this'} /></>
  );
}
function More({ slug, title }: { slug: string; title: string }) {
  const items = useApi<{ items: Card[] }>(`/products/${slug}/similar`).data?.items ?? [];
  return items.length ? <section className="section pdpmore"><h2>{title}</h2><Grid items={items} rail /></section> : null;
}
