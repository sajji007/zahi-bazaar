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

  const update = (i: number, qty: number) => { const n = [...lines]; if (qty <= 0) n.splice(i, 1); else n[i] = { ...n[i], qty: Math.min(100, qty) }; setLines(n); saveCart(n); setQuote(null); };

  // The total is worked out by itself as soon as the address is complete (no separate "Check total" press).
  const typed = !(authed && addressId && addressId !== 'new');
  const ready = lines.length > 0 && (!typed || (guest.name.trim().length >= 2 && guest.phone.trim().length >= 10 && guest.line1.trim().length >= 3));
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const bodyKey = JSON.stringify(body);
  useEffect(() => {
    if (!ready) { setQuote(null); setQuoteErr(null); return; }
    let live = true; setQuoting(true);
    const tm = setTimeout(() => {
      api<{ quote: Quote }>('/checkout/quote', { method: 'POST', body })
        .then((r) => { if (live) { setQuote(r.quote); setQuoteErr(null); } })
        .catch((e: Error) => { if (live) { setQuote(null); setQuoteErr(e.message); } })
        .finally(() => { if (live) setQuoting(false); });
    }, 450);
    return () => { live = false; clearTimeout(tm); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bodyKey, ready]);
  const ur = locale === 'ur';
  const chosen = addresses.find((a) => a.id === addressId);
  const place = () => act.run(async () => {
    const r = await api<{ orderId: string; orderNumber: string }>('/checkout/place', { method: 'POST', body, headers: { 'idempotency-key': idemKey } });
    saveCart([]);
    router.push(authed ? `/orders/${r.orderId}` : `/orders/placed?n=${encodeURIComponent(r.orderNumber)}`);
  });

  if (!lines.length) return <div className="card"><h1>{t('cart')}</h1><p className="muted">{t('empty')}</p><Link href="/">← Zahi Bazaar</Link></div>;
  return (
    <div className="cart3">
      <div className="stack">
        <h1 style={{ margin: 0 }}>{t('cart')}</h1>
        {lines.map((l, i) => (
          <div key={l.variantId} className="card cline">
            <div className="cinfo"><Link href={`/p/${l.slug}`} className="b">{l.title}</Link>
              <div className="muted">{l.storeName} · {({ seller_delivery: ur ? 'دکان ڈیلیور کرے گی' : 'Shop delivers', zahi_rider: 'Zahi rider', courier: 'Courier', pickup: ur ? 'دکان سے لیں' : 'Pick up' } as Record<string, string>)[l.method]}</div></div>
            <div className="cright"><span className="price">{rs(l.unitPrice * l.qty)}</span>
              <div className="stepper" role="group" aria-label="Quantity">
                <button type="button" onClick={() => update(i, l.qty - 1)} aria-label="One less">{l.qty === 1 ? '🗑' : '−'}</button>
                <span>{l.qty}</span>
                <button type="button" onClick={() => update(i, l.qty + 1)} aria-label="One more">+</button></div></div>
          </div>
        ))}
      </div>
      <div className="stack">
        <div className="card stack">
          <b>📍 {ur ? 'کہاں بھیجیں؟' : 'Deliver to'}</b>
          {authed && addresses.length > 0 && (
            <select value={addressId} onChange={(e) => setAddressId(e.target.value)} aria-label="Delivery address">
              {addresses.map((a) => <option key={a.id} value={a.id}>{a.label === 'home' ? 'Ghar' : a.label === 'office' ? 'Daftar' : 'Pata'} · {a.line1}{a.area_name ? `, ${a.area_name}` : ''}</option>)}
              <option value="new">+ {ur ? 'نیا پتہ' : 'New address'}</option>
            </select>
          )}
          {chosen && addressId !== 'new' && <div className="muted">{chosen.recipient_name} · {chosen.city_name}</div>}
          {typed && (
            <>
              {!authed && <p className="muted" style={{ margin: 0 }}><Link href="/login?next=/cart">{t('login')}</Link> · {ur ? 'یا بغیر اکاؤنٹ' : 'or continue as a guest'}</p>}
              {authed && <p className="muted" style={{ margin: 0 }}>{ur ? 'یہ پتہ آرڈر کے ساتھ آپ کے اکاؤنٹ میں محفوظ ہو جائے گا۔' : 'This address is saved to your account when you place the order.'}</p>}
              <label>Name</label><input value={guest.name} autoComplete="name" onChange={(e) => setGuest({ ...guest, name: e.target.value })} />
              <label>Mobile number</label><input value={guest.phone} inputMode="tel" autoComplete="tel" placeholder="03XX XXXXXXX" onChange={(e) => setGuest({ ...guest, phone: e.target.value })} />
              {areas.length > 0 && (
                <><label>Area (optional)</label>
                  <select value={guest.areaId} onChange={(e) => setGuest({ ...guest, areaId: e.target.value })}><option value="">Not listed / choose later</option>{areas.map((a) => <option key={a.id} value={a.id}>{a.name_en}</option>)}</select></>
              )}
              <label>House / street / mohalla</label><input value={guest.line1} autoComplete="street-address" onChange={(e) => setGuest({ ...guest, line1: e.target.value })} />
              <label>Landmark</label><input value={guest.landmark} onChange={(e) => setGuest({ ...guest, landmark: e.target.value })} />
            </>
          )}
        </div>
        <div className="card stack">
          <div className="row between"><span>{ur ? 'سامان' : 'Items'}</span><span>{rs(quote?.itemsTotal ?? lines.reduce((n, l) => n + l.unitPrice * l.qty, 0))}</span></div>
          <div className="row between"><span>{ur ? 'ڈیلیوری' : 'Delivery'}</span><span>{quote ? rs(quote.shippingTotal) : quoting ? '…' : '—'}</span></div>
          {quote && quote.discountTotal > 0 && <div className="row between"><span>{ur ? 'رعایت' : 'Discount'}</span><span>− {rs(quote.discountTotal)}</span></div>}
          <div className="row between"><b>{t('total')}</b><b style={{ fontSize: 24 }}>{quote ? rs(quote.grandTotal) : quoting ? '…' : '—'}</b></div>
          <div className="muted">💵 {body.paymentMethod === 'pay_at_pickup' ? (ur ? 'دکان پر ادائیگی' : 'Pay at the shop') : (ur ? 'کیش آن ڈیلیوری' : 'Cash on delivery')}</div>
          <details><summary className="muted" style={{ cursor: 'pointer' }}>🎟️ {ur ? 'کوپن ہے؟' : 'Have a coupon?'}</summary>
            <input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase())} placeholder="KPT10" style={{ marginTop: 6 }} /></details>
        </div>
        <Msg error={act.error ?? quoteErr} />
        {!ready && <p className="muted" style={{ margin: 0 }}>{ur ? 'نام، موبائل اور پتہ لکھیں، کل رقم خود آ جائے گی۔' : 'Fill in name, mobile and address; the total appears by itself.'}</p>}
        <div className="ordbar"><button className="btn big" style={{ width: '100%' }} disabled={!quote || quoting || act.busy} onClick={place}>
          {ur ? 'آرڈر کریں' : 'Order karein'}{quote ? ` · ${rs(quote.grandTotal)}` : ''}</button></div>
      </div>
    </div>
  );
}
