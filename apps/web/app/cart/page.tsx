'use client';
import Link from '@/components/Link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { api, getCity, isLoggedIn, mediaUrl, newIdempotencyKey, rs } from '@/lib/api';
import { getCart, saveCart, type CartLine } from '@/lib/cart';
import { pick, useI18n } from '@/lib/i18n';
import { useFlagOn, useSetting } from '@/lib/flags';
import { rememberGuestOrder, useArea } from '@/lib/place';
import { etaText, methodText } from '@/lib/labels';
import { Empty, Msg, useAction } from '@/components/ui';
import { Icon } from '@/components/icons';

type Method = CartLine['method'];
type Opt = { method: Method; charge: number; etaMinutes?: number; etaDays?: [number, number]; freeAbove?: number | null; minimumOrder?: number };
type Address = { id: string; label: string; recipient_name: string; line1: string; city_name: string; area_name: string | null; area_id: string | null; city_id: string };
type Quote = { itemsTotal: number; shippingTotal: number; discountTotal: number; taxTotal: number; includedTax?: number; grandTotal: number; couponApplied?: string | null; couponDiscount?: number; couponAuto?: boolean; dealDiscount?: number; coins?: { balance: number; usable: number; value: number; used: number } | null; oneTrip?: boolean; shipments?: { sellerId: string; shipping: number }[] };

export default function CartPage() {
  const { t, locale } = useI18n();
  const ur = locale === 'ur';
  const router = useRouter();
  const { area, areas, choose } = useArea();
  const guestAllowed = useFlagOn('guest_checkout');
  const [lines, setLines] = useState<CartLine[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [authed, setAuthed] = useState(false);
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [addressId, setAddressId] = useState('');
  const [f, setF] = useState({ name: '', phone: '', line1: '', landmark: '' });
  const [cityId, setCityId] = useState('');
  const [coupon, setCoupon] = useState(''), welcome = useSetting<string>('marketing.welcome_coupon_code'), couponsOn = useFlagOn('coupons');
  const bankOn = useFlagOn('bank_transfer'), bankText = useSetting<string>('payment.bank_transfer_instructions_en'), [byBank, setByBank] = useState(false), bank = bankOn && authed && byBank;
  const [useCoins, setUseCoins] = useState(false), [noAuto, setNoAuto] = useState(false), barOn = useFlagOn('free_delivery_bar');
  const [quote, setQuote] = useState<Quote | null>(null);
  const [options, setOptions] = useState<Record<string, Opt[]> | null>(null);
  const [want, setWant] = useState<Record<string, Method>>({}); // what the customer pressed, per shop
  // one key per checkout attempt: a double click or network retry can never create two orders
  const [idemKey] = useState(() => newIdempotencyKey());
  const act = useAction();

  useEffect(() => {
    const cart = getCart();
    setLines(cart); setWant(Object.fromEntries(cart.map((l) => [l.storeName, l.method]))); setAuthed(isLoggedIn()); setLoaded(true);
    const slug = getCity();
    api<{ cities: { id: string; slug: string }[] }>('/cities').then((r) => setCityId(r.cities.find((x) => x.slug === slug)?.id ?? '')).catch(() => {});
    if (isLoggedIn()) {
      api<{ addresses: Address[] }>('/me/addresses').then((r) => { setAddresses(r.addresses); if (r.addresses[0]) setAddressId(r.addresses[0].id); }).catch(() => {});
      api<{ user: { full_name?: string; phone?: string } }>('/auth/me').then((r) => setF((x) => ({ ...x, name: x.name || r.user.full_name || '', phone: x.phone || (r.user.phone ?? '').replace(/^\+92/, '0') }))).catch(() => {});
    }
  }, []);

  const saved = authed && addressId && addressId !== 'new' ? addresses.find((a) => a.id === addressId) : undefined;
  const destCity = saved?.city_id ?? cityId, destArea = saved ? saved.area_id : area?.id ?? null;

  // What each shop can do for this address. Asked again when the area, the address or the items change.
  const ids = [...new Set(lines.map((l) => l.variantId))].sort().join(',');
  useEffect(() => {
    if (!ids || !destCity) return;
    let live = true;
    api<{ options: Record<string, Opt[]> }>(`/delivery-options?city=${destCity}`, { method: 'POST', body: { variantIds: ids.split(','), areaId: destArea } })
      .then((r) => { if (live) setOptions(r.options); }).catch(() => { if (live) setOptions(null); });
    return () => { live = false; };
  }, [ids, destCity, destArea]);

  const shops = useMemo(() => [...new Set(lines.map((l) => l.storeName))].map((name) => {
    const own = lines.filter((l) => l.storeName === name);
    const lists = own.map((l) => options?.[l.variantId] ?? []);
    const common = (lists[0] ?? []).filter((o) => lists.every((x) => x.some((y) => y.method === o.method)));
    const method = common.find((o) => o.method === want[name])?.method ?? common[0]?.method ?? null;
    return { name, own, common, method, sum: own.reduce((n, l) => n + l.unitPrice * l.qty, 0) };
  }), [lines, options, want]);
  const allOk = shops.length > 0 && shops.every((s) => s.method);
  const anyHome = shops.some((s) => s.method && s.method !== 'pickup');

  const body = useMemo(() => ({
    items: shops.flatMap((s) => s.own.map((l) => ({ variantId: l.variantId, qty: l.qty, method: s.method ?? l.method }))),
    paymentMethod: bank ? 'bank_transfer' : anyHome ? 'cod' : 'pay_at_pickup',
    couponCode: coupon || null, autoCoupon: !coupon && !noAuto, useCoins,
    ...(saved ? { addressId: saved.id } : { guest: { ...f, landmark: f.landmark || undefined, areaId: area?.id ?? null, cityId } }),
  }), [shops, anyHome, bank, coupon, noAuto, useCoins, saved, f, area, cityId]);

  const update = (id: string, qty: number) => { const n = lines.flatMap((l) => l.variantId !== id ? [l] : qty <= 0 ? [] : [{ ...l, qty: Math.min(1000, qty) }]); setLines(n); saveCart(n); setQuote(null); };
  const mayOrder = authed || guestAllowed;
  const digits = f.phone.replace(/\D/g, '').length;
  const filled = !!saved || (f.name.trim().length >= 2 && digits >= 10 && f.line1.trim().length >= 3 && !!cityId);
  const ready = mayOrder && allOk && filled;
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const bodyKey = JSON.stringify(body);
  useEffect(() => {
    if (!ready) { setQuote(null); setQuoteErr(null); setQuoting(false); return; }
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

  const place = () => act.run(async () => {
    const r = await api<{ orderId: string; orderNumber: string }>('/checkout/place', { method: 'POST', body, headers: { 'idempotency-key': idemKey } });
    if (!authed) rememberGuestOrder(r.orderNumber, f.phone);
    saveCart([]);
    router.push(authed ? `/orders/${r.orderId}?new=1` : `/orders/placed?n=${encodeURIComponent(r.orderNumber)}`);
  });

  if (!loaded) return null;
  if (!lines.length) return <Empty icon="cart" text={ur ? 'آپ کی کارٹ خالی ہے۔' : 'Your cart is empty.'} href="/categories" action={ur ? 'خریداری شروع کریں' : 'Start shopping'} />;
  const itemsSum = lines.reduce((n, l) => n + l.unitPrice * l.qty, 0);
  const areaPicker = areas.length > 0 && !saved && (
    <label>{ur ? 'علاقہ / محلہ' : 'Area'}
      <select value={area?.id ?? ''} onChange={(e) => choose(e.target.value)}><option value="">{ur ? 'اپنا علاقہ چنیں' : 'Choose your area'}</option>
        {areas.map((a) => <option key={a.id} value={a.id}>{pick(locale, a.name_en, a.name_ur)}</option>)}</select></label>);
  return (
    <div className="cart3">
      <div className="stack">
        <h1 style={{ margin: 0 }}>{t('cart')}</h1>
        {shops.map((s) => (
          <section key={s.name} className="card cshop">
            <h2><Icon name="shop" size={19} /> {s.own[0].storeSlug ? <Link href={`/store/${s.own[0].storeSlug}`}>{s.name}</Link> : s.name}</h2>
            {s.own.map((l) => (
              <div key={l.variantId} className="cline">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={l.image ? mediaUrl(l.image) : '/brand/zahi-bazaar-logo-transparent.png'} alt="" className={l.image ? '' : 'noimg'} />
                <div className="cinfo"><Link href={`/p/${l.slug}`}>{pick(locale, l.title, l.titleUr)}</Link>
                  {l.options && Object.keys(l.options).length > 0 && <small>{Object.values(l.options).join(' / ')}</small>}
                  <span className="price">{rs(l.unitPrice * l.qty)}</span></div>
                <div className="stepper" role="group" aria-label={ur ? 'تعداد' : 'Quantity'}>
                  <button type="button" onClick={() => update(l.variantId, l.qty - 1)} aria-label={l.qty === 1 ? (ur ? 'نکالیں' : 'Remove') : (ur ? 'ایک کم' : 'One less')}>{l.qty === 1 ? <Icon name="trash" size={17} /> : '−'}</button>
                  <span>{l.qty}</span>
                  <button type="button" onClick={() => update(l.variantId, l.qty + 1)} aria-label={ur ? 'ایک اور' : 'One more'}>+</button></div>
              </div>
            ))}
            {s.common.length > 0 && <div className="ways" role="radiogroup" aria-label={ur ? 'ڈیلیوری' : 'Delivery'}>{s.common.map((o) => (
              <button type="button" role="radio" aria-checked={s.method === o.method} key={o.method} className={s.method === o.method ? 'on' : ''} onClick={() => setWant({ ...want, [s.name]: o.method })}>
                <Icon name={o.method === 'pickup' ? 'shop' : 'truck'} /><span><b>{methodText(o.method, ur)}</b><small>{[o.charge && !(o.freeAbove && s.sum >= o.freeAbove) ? rs(o.charge) : (ur ? 'مفت' : 'Free'), etaText(o, ur)].filter(Boolean).join(' · ')}</small></span></button>))}</div>}
            {barOn && (() => { const o = s.common.find((x) => x.method === s.method); if (!o?.freeAbove || !o.charge) return null; const left = o.freeAbove - s.sum, done = left <= 0;
              return <div className={`freebar${done ? ' done' : ''}`}><span>{done ? <><Icon name="check" size={17} /> {ur ? 'اس دکان کی ڈیلیوری مفت' : 'Free delivery from this shop'}</> : ur ? <>اتنا اور لیں: <b>{rs(left)}</b>، ڈیلیوری مفت</> : <>Add <b>{rs(left)}</b> more, delivery is free</>}</span><i><i style={{ width: `${Math.min(100, Math.round((s.sum / o.freeAbove) * 100))}%` }} /></i>{!done && s.own[0].storeSlug && <Link href={`/store/${s.own[0].storeSlug}`}>{ur ? 'دکان دیکھیں' : 'See the shop'}</Link>}</div>; })()}
            {options && !s.common.some((o) => o.method !== 'pickup') && (destArea || !areas.length
              ? <p className="muted">{ur ? 'یہ دکان آپ کے علاقے میں گھر پر ڈیلیوری نہیں کرتی۔' : 'This shop does not deliver to your area.'}{s.common.length ? '' : ur ? ' یہ چیزیں نکال دیں یا علاقہ بدلیں۔' : ' Remove these items or change the area.'}</p>
              : <div className="alert info">{ur ? 'گھر پر ڈیلیوری کے لیے اپنا علاقہ چنیں۔' : 'Choose your area to get home delivery.'}{areaPicker}{saved && <> <button className="linkbtn" onClick={() => setAddressId('new')}><u>{ur ? 'نیا پتہ لکھیں' : 'Enter a new address with your area'}</u></button></>}</div>)}
          </section>
        ))}
      </div>
      <div className="stack">
        {mayOrder ? <div className="card stack">
          <h2>{anyHome || !allOk ? (ur ? 'کہاں بھیجیں؟' : 'Deliver to') : (ur ? 'آپ کی تفصیل' : 'Your details')}</h2>
          {authed && addresses.length > 0 && (
            <select value={addressId} onChange={(e) => setAddressId(e.target.value)} aria-label={ur ? 'پتہ' : 'Delivery address'}>
              {addresses.map((a) => <option key={a.id} value={a.id}>{a.recipient_name} · {a.line1}{a.area_name ? `, ${a.area_name}` : ''}</option>)}
              <option value="new">{ur ? 'نیا پتہ' : 'New address'}</option>
            </select>
          )}
          {!saved && <>
            {!authed && <p className="muted" style={{ margin: 0 }}>{ur ? 'بغیر اکاؤنٹ آرڈر کریں، یا ' : 'Order without an account, or '}<Link href="/login?next=/cart">{ur ? 'لاگ ان کریں' : 'log in'}</Link></p>}
            <label>{ur ? 'نام' : 'Name'}<input value={f.name} autoComplete="name" onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
            <label>{ur ? 'موبائل نمبر' : 'Mobile number'}<input value={f.phone} inputMode="tel" autoComplete="tel" dir="ltr" placeholder="03XX XXXXXXX" onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
            {areaPicker}
            <label>{ur ? 'گھر، گلی' : 'House and street'}<input value={f.line1} autoComplete="street-address" onChange={(e) => setF({ ...f, line1: e.target.value })} /></label>
            <label>{ur ? 'قریب کی مشہور جگہ (اگر چاہیں)' : 'Nearby landmark (optional)'}<input value={f.landmark} placeholder={ur ? 'مثلاً جامع مسجد کے ساتھ' : 'e.g. next to Jamia Masjid'} onChange={(e) => setF({ ...f, landmark: e.target.value })} /></label>
          </>}
        </div> : <div className="card stack joinbox">
          <h2>{ur ? 'آرڈر کے لیے اکاؤنٹ بنائیں' : 'Create an account to order'}</h2>
          <p>{ur ? 'صرف نام، ای میل، موبائل نمبر اور پاس ورڈ۔ آپ کی کارٹ محفوظ رہے گی۔' : 'Just your name, email, mobile number and a password. Your cart stays as it is.'}</p>
          <Link className="btn big" href="/register?next=/cart">{t('register')}</Link>
          <Link className="btn big ghost" href="/login?next=/cart">{t('login')}</Link>
        </div>}
        <div className="card stack bill">
          <div><span>{ur ? 'سامان' : 'Items'}</span><span>{rs(quote?.itemsTotal ?? itemsSum)}</span></div>
          <div><span>{ur ? 'ڈیلیوری' : 'Delivery'}</span><span>{quote ? (quote.shippingTotal ? rs(quote.shippingTotal) : (ur ? 'مفت' : 'Free')) : quoting ? '…' : '—'}</span></div>
          {quote?.oneTrip && quote.shippingTotal > 0 && <p className="muted">{ur ? 'سب دکانوں کا سامان ایک ہی چکر میں' : 'All shops in one trip'}</p>}
          {quote && (() => { const deal = quote.dealDiscount ?? 0, cp = quote.couponDiscount ?? 0, co = (quote.coins?.used ?? 0) * (quote.coins?.usable ? quote.coins.value / quote.coins.usable : 0), rest = quote.discountTotal - deal - cp - co;
            return <>{deal > 0 && <div className="less"><span>{ur ? 'ڈیل کی رعایت' : 'Deal'}</span><span>− {rs(deal)}</span></div>}{cp > 0 && <div className="less"><span>{ur ? 'کوپن' : 'Coupon'} {quote.couponAuto && <button type="button" className="linkbtn" onClick={() => setNoAuto(true)}><u>{ur ? 'نہ لگائیں' : 'don’t use'}</u></button>}</span><span>− {rs(cp)}</span></div>}
              {co > 0 && <div className="less"><span>{ur ? 'کوائن' : 'Coins'}</span><span>− {rs(co)}</span></div>}{rest > 0 && <div className="less"><span>{ur ? 'ڈیلیوری مفت' : 'Free delivery'}</span><span>− {rs(rest)}</span></div>}</>; })()}
          {quote?.coins && quote.coins.usable > 0 && <label className="ck"><input type="checkbox" checked={useCoins} onChange={(e) => setUseCoins(e.target.checked)} /> {ur ? `${quote.coins.usable} کوائن لگائیں، ${rs(quote.coins.value)} کم` : `Use ${quote.coins.usable} coins, ${rs(quote.coins.value)} less`}</label>}
          {quote && quote.taxTotal > 0 && <div><span>{ur ? 'ٹیکس' : 'Tax'}</span><span>{rs(quote.taxTotal)}</span></div>}
          <div className="sum"><b>{t('total')}</b><b>{quote ? rs(quote.grandTotal) : quoting ? '…' : '—'}</b></div>
          {quote && !!quote.includedTax && <p className="muted">{ur ? `قیمت میں ${rs(quote.includedTax)} ٹیکس شامل ہے` : `Includes ${rs(quote.includedTax)} tax`}</p>}
          {bankOn && authed && <div className="ways" role="radiogroup" aria-label={ur ? 'ادائیگی' : 'Payment'}><button type="button" role="radio" aria-checked={!bank} className={bank ? '' : 'on'} onClick={() => setByBank(false)}><Icon name="cash" /><span><b>{ur ? 'نقد' : 'Cash'}</b></span></button><button type="button" role="radio" aria-checked={bank} className={bank ? 'on' : ''} onClick={() => setByBank(true)}><Icon name="lock" /><span><b>{ur ? 'بینک ٹرانسفر' : 'Bank transfer'}</b></span></button></div>}
          {bank && bankText && <p style={{ whiteSpace: 'pre-line' }} className="muted">{bankText}</p>}
          <p className="muted"><Icon name="cash" size={18} /> {bank ? (ur ? 'آرڈر کے بعد رسید نمبر لکھیں' : 'After ordering, write the receipt number') : anyHome || !shops.some((s) => s.method) ? (ur ? 'سامان ملنے پر نقد ادائیگی' : 'Pay cash when it arrives') : (ur ? 'دکان پر ادائیگی' : 'Pay at the shop')}</p>
          {authed && couponsOn && <details open={!!welcome}><summary className="muted">{ur ? 'کوپن ہے؟' : 'Have a coupon?'}</summary>
            <input value={coupon} onChange={(e) => setCoupon(e.target.value.toUpperCase().trim())} aria-label={ur ? 'کوپن' : 'Coupon'} style={{ marginTop: 6 }} />{welcome && !coupon && <button type="button" className="btn ghost sm" style={{ marginTop: 6 }} onClick={() => setCoupon(welcome.toUpperCase())}>{ur ? `پہلا آرڈر؟ ${welcome} لگائیں` : `First order? Use ${welcome}`}</button>}</details>}
        </div>
        <Msg error={act.error ?? quoteErr} />
        {mayOrder && <div className="ordbar">
          {!ready && <p className="muted">{!filled ? (ur ? 'نام، موبائل اور پتہ لکھیں تو کل رقم آ جائے گی۔' : 'Fill in your name, mobile and address to see the total.') : (ur ? 'اپنا علاقہ چنیں۔' : 'Choose your area to continue.')}</p>}
          <button className="btn big" disabled={!quote || quoting || act.busy} onClick={place}>{ur ? 'آرڈر کریں' : 'Place order'}{quote ? ` · ${rs(quote.grandTotal)}` : ''}</button></div>}
      </div>
    </div>
  );
}
