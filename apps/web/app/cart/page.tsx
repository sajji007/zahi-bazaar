'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api, getCity, isLoggedIn, newIdempotencyKey, rs } from '@/lib/api';
import { getCart, saveCart, type CartLine } from '@/lib/cart';
import { useI18n } from '@/lib/i18n';
import { Msg, useAction } from '@/components/ui';

type Address = { id: string; label: string; recipient_name: string; line1: string; city_name: string; area_name: string | null; city_id: string };
type Quote = { shipments: { sellerId: string; method: string; itemsTotal: number; shipping: number; discount: number; payable: number;
  items: { title: string; qty: number; unitPrice: number }[] }[]; itemsTotal: number; shippingTotal: number; discountTotal: number; taxTotal: number; grandTotal: number };

export default function CartPage() {
  const { t, locale } = useI18n();
  const router = useRouter();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [authed, setAuthed] = useState(false);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState('');
  const [guest, setGuest] = useState({ name: '', phone: '', line1: '', landmark: '', cityId: '', areaId: '' });
  const [areas, setAreas] = useState<{ id: string; name_en: string }[]>([]);
  const [cityId, setCityId] = useState('');
  const [coupon, setCoupon] = useState('');
  const [quote, setQuote] = useState<Quote | null>(null);
  // one key per checkout attempt: a double click or network retry can never create two orders
  const [idemKey] = useState(() => newIdempotencyKey());
  const act = useAction();

  useEffect(() => {
    setLines(getCart()); setAuthed(isLoggedIn());
    const slug = getCity();
    api<{ cities: { id: string; slug: string }[] }>('/cities').then((r) => {
      const c = r.cities.find((x) => x.slug === slug); if (c) { setCityId(c.id); setGuest((g) => ({ ...g, cityId: c.id })); }
    }).catch(() => {});
    if (slug) api<{ areas: { id: string; name_en: string }[] }>(`/cities/${slug}/areas`).then((r) => setAreas(r.areas)).catch(() => {});
    if (isLoggedIn()) api<{ addresses: Address[] }>('/me/addresses').then((r) => { setAddresses(r.addresses); if (r.addresses[0]) setAddressId(r.addresses[0].id); }).catch(() => {});
  }, []);

  const body = useMemo(() => ({
    items: lines.map((l) => ({ variantId: l.variantId, qty: l.qty, method: l.method })),
    paymentMethod: lines.every((l) => l.method === 'pickup') ? 'pay_at_pickup' : 'cod',
    couponCode: coupon || null,
    ...(authed && addressId && addressId !== 'new' ? { addressId } : { guest: { ...guest, areaId: guest.areaId || null, cityId: guest.cityId || cityId } }),
  }), [lines, coupon, authed, addressId, guest, cityId]);

  const update = (i: number, qty: number) => { const n = [...lines]; if (qty <= 0) n.splice(i, 1); else n[i] = { ...n[i], qty }; setLines(n); saveCart(n); setQuote(null); };

  if (!lines.length) return <div className="card"><h1>{t('cart')}</h1><p className="muted">{t('empty')}</p><Link href="/">← Zahi Bazaar</Link></div>;
  return (
    <div className="two">
      <div className="stack">
        <h1>{t('cart')}</h1>
        {lines.map((l, i) => (
          <div key={l.variantId} className="card row between">
            <div><Link href={`/p/${l.slug}`}>{l.title}</Link><div className="muted">{l.storeName} · {l.method.replace('_', ' ')}</div></div>
            <div className="row"><span className="price">{rs(l.unitPrice * l.qty)}</span>
              <input type="number" min={0} max={100} value={l.qty} style={{ width: 70 }} onChange={(e) => update(i, Number(e.target.value))} />
              <button className="btn ghost" onClick={() => update(i, 0)}>✕</button></div>
          </div>
        ))}
      </div>
      <div className="stack card">
        <h2 style={{ marginTop: 0 }}>{locale === 'ur' ? 'ڈیلیوری کا پتہ' : 'Delivery address'}</h2>
        {authed && addresses.length > 0 && (
          <select value={addressId} onChange={(e) => { setAddressId(e.target.value); setQuote(null); }}>
            {addresses.map((a) => <option key={a.id} value={a.id}>{a.recipient_name} — {a.line1}, {a.area_name ?? ''} {a.city_name}</option>)}
            <option value="new">+ New address</option>
          </select>
        )}
        {(!authed || addresses.length === 0 || addressId === 'new') && (
          <>
            {!authed && <p className="muted"><Link href="/login?next=/cart">{t('login')}</Link> · or continue as a guest</p>}
            {authed && <p className="muted">This address is saved to your account when you place the order.</p>}
            <label>Name</label><input value={guest.name} onChange={(e) => { setGuest({ ...guest, name: e.target.value }); setQuote(null); }} />
            <label>Mobile number</label><input value={guest.phone} inputMode="tel" placeholder="03XX XXXXXXX" onChange={(e) => { setGuest({ ...guest, phone: e.target.value }); setQuote(null); }} />
            {areas.length > 0 ? (
              <>
                <label>Area (optional)</label>
                <select value={guest.areaId} onChange={(e) => { setGuest({ ...guest, areaId: e.target.value }); setQuote(null); }}><option value="">Not listed / choose later</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name_en}</option>)}</select>
              </>
            ) : <p className="muted">Write your mohalla or area with the house / street below.</p>}
            <label>House / street / mohalla</label><input value={guest.line1} onChange={(e) => { setGuest({ ...guest, line1: e.target.value }); setQuote(null); }} />
            <label>Landmark</label><input value={guest.landmark} onChange={(e) => { setGuest({ ...guest, landmark: e.target.value }); setQuote(null); }} />
          </>
        )}
        <label>Coupon</label><input value={coupon} onChange={(e) => { setCoupon(e.target.value.toUpperCase()); setQuote(null); }} />
        <button className="btn secondary" disabled={act.busy} onClick={() => act.run(async () => setQuote((await api<{ quote: Quote }>('/checkout/quote', { method: 'POST', body })).quote))}>
          {locale === 'ur' ? 'کل رقم دیکھیں' : 'Check total'}
        </button>
        {quote && (
          <div className="stack">
            {quote.shipments.map((s, i) => (
              <div key={i} className="muted">Shipment {i + 1} ({s.method.replace('_', ' ')}): {rs(s.itemsTotal)} + delivery {rs(s.shipping)}{s.discount ? ` − ${rs(s.discount)}` : ''} = <b>{rs(s.payable)}</b></div>
            ))}
            <div className="row between"><b>{t('total')}</b><b className="price" style={{ fontSize: 22 }}>{rs(quote.grandTotal)}</b></div>
            <button className="btn" disabled={act.busy} onClick={() => act.run(async () => {
              const r = await api<{ orderId: string; orderNumber: string }>('/checkout/place', { method: 'POST', body, headers: { 'idempotency-key': idemKey } });
              saveCart([]);
              router.push(authed ? `/orders/${r.orderId}` : `/orders/placed?n=${encodeURIComponent(r.orderNumber)}`);
            })}>{t('checkout')}</button>
          </div>
        )}
        <Msg error={act.error} />
      </div>
    </div>
  );
}
