'use client';
import Link from '@/components/Link';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api, isLoggedIn, mediaUrl, rs } from '@/lib/api';
import { useFlagOn, useFlags } from '@/lib/flags';
import { uploadFile } from '@/lib/upload';
import { every } from '@/lib/tick';
import { Msg, useAction, useApi } from '@/components/ui';
import { SellerProducts } from '@/components/SellerProducts';
import { SellerCoupons, SellerMoney, SellerReturns, SellerReviews, SellerTeam } from '@/components/SellerMore';
import { SellerOrders } from '@/components/SellerOrders';
import { SellerBulk, SellerDeals } from '@/components/SellerOffers';
import { Agreement } from '@/components/Agreement';
import { ShareShop, ShopLook } from '@/components/ShopLook';
import { Icon } from '@/components/icons';
import { WorkBar, WorkDoor } from '@/components/WorkDoor';
import { PushCard } from '@/components/PushCard';
import { ChatList, ChatRoom } from '@/components/Chat';
import { LocationPicker, MapLink, type Point } from '@/components/location';

const STATUS_LABEL: Record<string, string> = { pending_verification: 'Manzoori ka intezar', rejected: 'Manzoor nahi hui', suspended: 'Rok di gayi', temporarily_closed: 'Filhal band', draft: 'Adhoori' };
const TAB_LABEL: Record<string, string> = { dashboard: 'Home', orders: 'Orders', chat: 'Chat', products: 'Saman', shop: 'Meri dukaan', delivery: 'Delivery', documents: 'Documents', earnings: 'Kamai', returns: 'Wapsi', money: 'Hisab', offers: 'Offer aur rate', coupons: 'Coupons', reviews: 'Raaye', team: 'Team' };
const TAB_ICON: Record<string, string> = { dashboard: 'home', orders: 'box', chat: 'chat', products: 'tag', shop: 'shop', delivery: 'truck', documents: 'page', earnings: 'chart', returns: 'back', money: 'cash', offers: 'heart', coupons: 'bolt', reviews: 'star', team: 'user' };
const UR_DAYS = ['Itwar', 'Peer', 'Mangal', 'Budh', 'Jumeraat', 'Juma', 'Hafta'];
const ORDER_STATUS: Record<string, string> = {
  pending: 'Naya order', confirmed: 'Qabool', preparing: 'Tayyar ho raha hai', ready_for_pickup: 'Uthane ke liye tayyar', assigned_for_delivery: 'Rider ko diya',
  shipped: 'Courier se bheja', out_for_delivery: 'Raste mein', delivered: 'Pohanch gaya', completed: 'Mukammal', cancelled: 'Cancel',
  delivery_failed: 'Nahi pohancha', returned: 'Wapas aa gaya' };
const ACTION_LABEL: Record<string, string> = {
  confirmed: 'Order qabool karein', cancelled: 'Cancel karein', preparing: 'Tayyari shuru karein', ready_for_pickup: 'Tayyar hai', assigned_for_delivery: 'Le jane wale ko dein',
  shipped: 'Courier ko de diya', out_for_delivery: 'Raste mein nikla', delivered: 'Gahak ko de diya', delivery_failed: 'Nahi de saka', returned: 'Dukaan par wapas aaya' };
const SETUP_LABEL: Record<string, [string, string]> = {
  documents: ['Shanakhti card ki dono taraf ki tasveer', 'documents'], agreement: ['Agreement par dastkhat', 'documents'], approved: ['Zahi Bazaar aap ki dukaan manzoor kare', 'documents'], location: ['Dukaan naqshe par lagayein', ''],
  delivery: ['Delivery ka charge aur ilaqa', 'delivery'], first_product: ['Pehla saman dalein', 'products'], live: ['Pehla saman live ho', 'products'] };
/** How a delivery time reads for customers: "30 min", "1 hour", "1.5 hours", "1 day". */
function etaText(m: number): string {
  if (!m || m < 1) return '—';
  if (m < 60) return `${m} min`;
  if (m < 1440) { const h = Math.round(m / 30) / 2; return `${h} hour${h === 1 ? '' : 's'}`; }
  const d = Math.round(m / 1440); return `${d} day${d === 1 ? '' : 's'}`;
}
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DASH_LABEL: Record<string, string> = {
  new_orders: 'Naye orders', in_progress: 'Chal rahe orders', delivered_30d: 'Delivered (30 days)', sales_30d: 'Sales (30 days)',
  payable: 'Aap ko milne hain', commissionReceivable: 'Commission dena hai', net: 'Balance',
};
type Mine = { id: string; business_name: string; status: string; city_id: string; new_orders_restricted: boolean; restriction_reason: string | null; rejection_reason: string | null;
  shop_address?: string; latitude?: number | null; longitude?: number | null };
const NEXT: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'], confirmed: ['preparing', 'cancelled'], preparing: ['ready_for_pickup', 'assigned_for_delivery', 'shipped'],
  assigned_for_delivery: ['out_for_delivery'], out_for_delivery: ['delivered', 'delivery_failed'], ready_for_pickup: ['delivered'], delivery_failed: ['out_for_delivery', 'returned'],
};

function Register({ onDone }: { onDone: () => void }) {
  const cities = useApi<{ cities: { id: string; name_en: string; name_ur: string | null; seller_registration: boolean; launch_state: string }[] }>('/cities');
  const [f, setF] = useState({ businessName: '', ownerName: '', contactPhone: '', cityId: '', shopAddress: '', storeName: '' });
  const [loc, setLoc] = useState<Point | null>(null);
  const act = useAction();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const open = cities.data?.cities.filter((c) => c.seller_registration) ?? [];
  return (
    <form className="card stack" style={{ maxWidth: 560 }} onSubmit={(e) => { e.preventDefault(); act.run(() => api('/seller/register', { method: 'POST', body: { ...f, storeName: f.storeName || f.businessName, ...(loc ?? {}) } }), 'Dukaan ki maloomat mehfooz. Ab kaghzat ki tasveer dein.').then((r) => r && onDone()); }}>
      <h2 style={{ marginTop: 0 }}>Apni dukaan kholein</h2>
      <ol className="muted" style={{ margin: 0, paddingInlineStart: 18 }}>
        <li><b>Dukaan ki maloomat</b> (yeh form)</li>
        <li><b>Shanakhti card</b> ki dono taraf aur <b>dukaan ki tasveer</b> (agla page)</li>
        <li>Zahi Bazaar check kar ke manzoor karega. Phir aap apna saman dalein.</li>
      </ol>
      <label>Dukaan ka naam</label><input value={f.businessName} onChange={set('businessName')} required />
      <label>Malik ka naam (shanakhti card wala)</label><input value={f.ownerName} onChange={set('ownerName')} required />
      <label>Mobile number</label><input value={f.contactPhone} onChange={set('contactPhone')} inputMode="tel" placeholder="03001234567" required />
      <label>Sheher</label><select value={f.cityId} onChange={set('cityId')} required><option value="">—</option>{open.map((c) => <option key={c.id} value={c.id}>{c.name_en}{c.name_ur ? ` · ${c.name_ur}` : ''}</option>)}</select>
      {cities.data && !open.length && <div className="alert info">Abhi kisi sheher mein nayi dukaan nahi khul rahi.</div>}
      <label>Dukaan ka pata</label><input value={f.shopAddress} onChange={set('shopAddress')} placeholder="Bazaar, gali, qareeb ki jagah" required />
      <label>Dukaan naqshe par (zaroori nahi, dukaan par khare ho kar karein)</label>
      <LocationPicker value={loc} onChange={setLoc} />
      <label>Gahak ko nazar aane wala naam (khali chhorein to dukaan ka naam)</label><input value={f.storeName} onChange={set('storeName')} />
      <button className="btn" disabled={act.busy}>Aage: kaghzat</button>
      <Msg error={act.error} ok={act.ok} />
    </form>
  );
}

type DocState = { requirements: { doc_type: string; label_en: string; label_ur: string | null; is_required: boolean }[];
  documents: { id: string; doc_type: string; status: string; created_at: string }[] };
const DOC_NAME: Record<string, string> = { cnic_front: 'Shanakhti card, samne', cnic_back: 'Shanakhti card, peeche', shop_photo: 'Dukaan ki tasveer', ntn: 'NTN', other: 'Aur koi kaghaz' };
const DOC_STATUS: Record<string, [string, string]> = {
  submitted: ['Check ho raha hai', 'orange'], pending: ['Check ho raha hai', 'orange'], accepted: ['Manzoor', 'green'], rejected: ['Theek nahi, dobara dalein', 'red'],
};

/** Verification checklist: what is needed, what was uploaded, and the review result. Shown until the shop is approved. */
function Documents({ sellerId, compact }: { sellerId: string; compact?: boolean }) {
  const st = useApi<DocState>(`/seller/${sellerId}/documents`, [sellerId]);
  const act = useAction();
  const upload = (docType: string, file?: File) => file && act.run(async () => {
    const u = await uploadFile(file, 'seller_document', sellerId);
    await api(`/seller/${sellerId}/documents`, { method: 'POST', body: { docType, storageKey: u.key } });
    st.reload();
  }, 'Pohanch gaya. Zahi Bazaar check karega.');
  const latest = (t: string) => st.data?.documents.find((d) => d.doc_type === t);
  const missing = st.data?.requirements.filter((r) => r.is_required && !['accepted', 'submitted', 'pending'].includes(latest(r.doc_type)?.status ?? '')) ?? [];
  return (
    <div className="card stack" style={{ maxWidth: 620 }}>
      <h3 style={{ marginTop: 0 }}>{compact ? 'Qadam 2: shanakhti kaghaz' : 'Shanakhti kaghaz'}</h3>
      {missing.length > 0
        ? <div className="alert info">Yeh dalein: {missing.map((m) => DOC_NAME[m.doc_type] ?? m.label_en).join(', ')}. In ke check hone ke baad dukaan manzoor hogi.</div>
        : st.data && <div className="alert ok">Sab kaghaz aa gaye. Zahi Bazaar check kar ke jawab dega.</div>}
      {st.data?.requirements.map((r) => { const d = latest(r.doc_type); const [label, tone] = DOC_STATUS[d?.status ?? ''] ?? ['Abhi nahi dala', 'gray'];
        return (
          <div key={r.doc_type} className="row between" style={{ flexWrap: 'wrap', gap: 8, borderBottom: '1px solid var(--zb-border)', paddingBottom: 8 }}>
            <div><b>{DOC_NAME[r.doc_type] ?? r.label_en}</b> {r.label_ur && <span dir="rtl" className="muted">{r.label_ur}</span>} {r.is_required ? '' : <span className="muted">(zaroori nahi)</span>}
              <div><span className={`badge ${tone}`}>{label}</span></div></div>
            {d?.status !== 'accepted' && <label className="btn secondary" style={{ cursor: 'pointer' }}>{d ? 'Dobara dalein' : 'Tasveer dalein'}
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" style={{ display: 'none' }} disabled={act.busy}
                onChange={(e) => { upload(r.doc_type, e.target.files?.[0]); e.target.value = ''; }} /></label>}
          </div>
        ); })}
      <p className="muted" style={{ margin: 0 }}>Tasveer ya PDF, 8 MB tak. Yeh sirf aap aur Zahi Bazaar ka daftar dekh sakta hai.</p>
      <Msg error={act.error ?? st.error} ok={act.ok} />
    </div>
  );
}

type DeliveryData = {
  settings: { self_delivery_enabled: boolean; default_charge: number; free_delivery_above: number | null; minimum_order: number; estimated_minutes: number;
    working_hours: { start: string; end: string }; weekly_holidays: number[]; paused: boolean; daily_capacity: number | null } | null;
  coverage: { area_id: string | null; zone_id: string | null; charge: number | null }[];
  areas: { id: string; name_en: string; name_ur: string | null }[];
  store: { pickup_enabled: boolean; pickup_address: string | null } | null;
};

/** Delivery charges, hours and areas, plus store pickup: one simple form. Amounts are typed in rupees. */
function Delivery({ sellerId, onSaved }: { sellerId: string; onSaved?: () => void }) {
  const d = useApi<DeliveryData>(`/seller/${sellerId}/delivery`, [sellerId]);
  const pickupOn = useFlagOn('store_pickup');
  const [f, setF] = useState<null | { self: boolean; charge: string; freeAbove: string; minOrder: string; minutes: string; start: string; end: string; holidays: number[]; paused: boolean;
    pickup: boolean; pickupAddress: string; allAreas: boolean; areas: Record<string, string> }>(null);
  const act = useAction();
  useEffect(() => {
    if (!d.data || f) return;
    const st = d.data.settings;
    const areaRows = d.data.coverage.filter((c) => c.area_id);
    setF({ self: st?.self_delivery_enabled ?? true, charge: String((st?.default_charge ?? 10000) / 100), freeAbove: st?.free_delivery_above != null ? String(st.free_delivery_above / 100) : '',
      minOrder: String((st?.minimum_order ?? 0) / 100), minutes: String(st?.estimated_minutes ?? 60),
      start: st?.working_hours?.start ?? '09:00', end: st?.working_hours?.end ?? '21:00', holidays: st?.weekly_holidays ?? [], paused: st?.paused ?? false,
      pickup: d.data.store?.pickup_enabled ?? false, pickupAddress: d.data.store?.pickup_address ?? '',
      allAreas: areaRows.length === 0, areas: Object.fromEntries(areaRows.map((c) => [c.area_id!, c.charge != null ? String(c.charge / 100) : ''])) });
  }, [d.data, f]);
  if (!d.data || !f) return <Msg error={d.error} />;
  const paisa = (v: string) => Math.round(Number(v || '0') * 100);
  const save = () => act.run(async () => {
    await api(`/seller/${sellerId}/delivery-settings`, { method: 'PUT', body: { selfDeliveryEnabled: f.self, defaultCharge: paisa(f.charge),
      freeDeliveryAbove: f.freeAbove ? paisa(f.freeAbove) : null, minimumOrder: paisa(f.minOrder), estimatedMinutes: Math.min(10080, Math.max(10, Math.round(Number(f.minutes || '60')))),
      workingHours: { start: f.start, end: f.end }, weeklyHolidays: f.holidays, paused: f.paused, dailyCapacity: null } });
    await api(`/seller/${sellerId}/coverage`, { method: 'PUT', body: { entries: f.allAreas ? [] : Object.entries(f.areas).map(([areaId, ch]) => ({ areaId, charge: ch ? paisa(ch) : null })) } });
    await api(`/seller/${sellerId}/store`, { method: 'PATCH', body: { pickupEnabled: f.pickup, ...(f.pickupAddress ? { pickupAddress: f.pickupAddress } : {}) } });
    onSaved?.();
  }, 'Delivery ki settings mehfooz');
  const set = (patch: Partial<typeof f>) => setF({ ...f, ...patch });
  return (
    <div className="card stack" style={{ maxWidth: 680 }}>
      <h3 style={{ marginTop: 0 }}>{pickupOn ? 'Delivery aur pickup' : 'Delivery'}</h3>
      <label><input type="checkbox" checked={f.self} onChange={(e) => set({ self: e.target.checked })} /> Meri dukaan khud ghar tak pohanchati hai</label>
      {f.self && <>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div><label>Delivery charge (Rs)</label><input type="number" min={0} value={f.charge} onChange={(e) => set({ charge: e.target.value })} style={{ maxWidth: 140 }} /></div>
          <div><label>Itne se upar muft (Rs)</label><input type="number" min={0} value={f.freeAbove} onChange={(e) => set({ freeAbove: e.target.value })} style={{ maxWidth: 160 }} /></div>
          <div><label>Kam se kam order (Rs)</label><input type="number" min={0} value={f.minOrder} onChange={(e) => set({ minOrder: e.target.value })} style={{ maxWidth: 140 }} /></div>
          <div><label>Kitne minute mein</label><input type="number" min={10} step={5} value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} style={{ maxWidth: 120 }} />
            <div className="row" style={{ gap: 4, flexWrap: 'wrap', marginTop: 4 }}>{[30, 45, 60, 90, 120].map((m) => (
              <button key={m} type="button" className={Number(f.minutes) === m ? 'btn' : 'btn ghost'} style={{ padding: '2px 8px' }} onClick={() => set({ minutes: String(m) })}>{m < 60 ? `${m} min` : m % 60 ? `${m / 60} hr` : `${m / 60} hr`}</button>))}</div>
            <div className="muted" style={{ fontSize: 12 }}>Gahak ko nazar aata hai: {etaText(Number(f.minutes) || 0)}</div></div>
        </div>
        <b>Kahan tak delivery karte hain?</b>
        <label><input type="radio" checked={f.allAreas} onChange={() => set({ allAreas: true })} /> Poore sheher mein, aik hi charge</label>
        <label><input type="radio" checked={!f.allAreas} onChange={() => set({ allAreas: false })} disabled={!d.data.areas.length} /> Sirf in mohallon mein (har aik ka apna charge)</label>
        {!d.data.areas.length && <p className="muted" style={{ margin: 0 }}>Abhi is sheher ke mohalle nahi dale gaye, is liye delivery poore sheher mein hai.</p>}
        {!f.allAreas && <div className="stack" style={{ gap: 4 }}>{d.data.areas.map((a) => { const on = a.id in f.areas; return (
          <div key={a.id} className="row" style={{ gap: 8 }}>
            <label style={{ minWidth: 200 }}><input type="checkbox" checked={on} onChange={(e) => { const next = { ...f.areas }; if (e.target.checked) next[a.id] = ''; else delete next[a.id]; set({ areas: next }); }} /> {a.name_en} {a.name_ur && <span dir="rtl" className="muted">{a.name_ur}</span>}</label>
            {on && <input type="number" min={0} placeholder={`Charge (Rs), empty = ${f.charge}`} value={f.areas[a.id]} onChange={(e) => set({ areas: { ...f.areas, [a.id]: e.target.value } })} style={{ maxWidth: 200 }} />}
          </div>); })}</div>}
      </>}
      <b>Dukaan ka waqt</b>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div><label>Khulti hai</label><input type="time" value={f.start} onChange={(e) => set({ start: e.target.value })} /></div>
        <div><label>Band hoti hai</label><input type="time" value={f.end} onChange={(e) => set({ end: e.target.value })} /></div>
      </div>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>Chhutti: {DAYS.map((dname, i) => <label key={dname}><input type="checkbox" checked={f.holidays.includes(i)}
        onChange={(e) => set({ holidays: e.target.checked ? [...f.holidays, i] : f.holidays.filter((x) => x !== i) })} /> {dname}</label>)}</div>
      {pickupOn && <><label><input type="checkbox" checked={f.pickup} onChange={(e) => set({ pickup: e.target.checked })} /> Customers can also pick up from my shop</label>
      {f.pickup && <input placeholder="Uthane ka pata (khali = dukaan ka pata)" value={f.pickupAddress} onChange={(e) => set({ pickupAddress: e.target.value })} />}</>}
      <label><input type="checkbox" checked={f.paused} onChange={(e) => set({ paused: e.target.checked })} /> Filhal delivery rok dein</label>
      <p><button className="btn" disabled={act.busy} onClick={save}>Delivery save karein</button></p>
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

type ShopData = { shop: { business_name: string; owner_name: string; contact_phone: string | null; contact_email: string | null; shop_address: string | null;
  name: string; name_ur: string | null; slug: string; description: string | null; description_ur: string | null; logo_key: string | null; banner_key: string | null; photo_keys: string[]; notice: string | null; color: string | null } };

/** "My shop": what customers see (name, logo, about) and the shop's contact details. Timings and pickup are on the Delivery tab. */
function MyShop({ sellerId, isOwner, onSaved }: { sellerId: string; isOwner: boolean; onSaved: () => void }) {
  const d = useApi<ShopData>(`/seller/${sellerId}/shop`, [sellerId]);
  const [f, setF] = useState<null | { name: string; nameUr: string; description: string; descriptionUr: string; phone: string; address: string }>(null);
  const act = useAction(), look = useFlagOn('shop_look');
  useEffect(() => {
    if (!d.data || f) return;
    const sh = d.data.shop;
    setF({ name: sh.name, nameUr: sh.name_ur ?? '', description: sh.description ?? '', descriptionUr: sh.description_ur ?? '', phone: sh.contact_phone ?? '', address: sh.shop_address ?? '' });
  }, [d.data, f]);
  if (!d.data || !f) return <Msg error={d.error} />;
  const sh = d.data.shop;
  const save = () => act.run(async () => {
    await api(`/seller/${sellerId}/store`, { method: 'PATCH', body: { name: f.name, nameUr: f.nameUr, description: f.description, descriptionUr: f.descriptionUr } });
    if (isOwner) await api(`/seller/${sellerId}/profile`, { method: 'PATCH', body: { contactPhone: f.phone || undefined, shopAddress: f.address || undefined } });
    d.reload(); onSaved();
  }, 'Dukaan ki maloomat mehfooz');
  const logo = (file?: File) => file && act.run(async () => {
    const u = await uploadFile(file, 'store_logo', sellerId);
    await api(`/seller/${sellerId}/store`, { method: 'PATCH', body: { logoKey: u.key } });
    d.reload();
  }, 'Logo mehfooz');
  return (<div className="stack" style={{ maxWidth: 760 }}>
    {look && <ShopLook sellerId={sellerId} shop={sh} onSaved={d.reload} />}
    <ShareShop shop={sh} />
    <div className="card stack">
      <h3 style={{ marginTop: 0 }}>Naam, logo aur rabta</h3>
      <div className="row" style={{ gap: 12 }}>
        <img src={mediaUrl(sh.logo_key)} alt="Shop logo" width={72} height={72} style={{ objectFit: 'cover', borderRadius: 12, background: '#fff' }} />
        <label className="btn secondary" style={{ cursor: 'pointer' }}>{sh.logo_key ? 'Logo badlein' : 'Logo lagayein'}<input type="file" accept="image/jpeg,image/png,image/webp" style={{ display: 'none' }}
          onChange={(e) => { logo(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <Link href={`/store/${sh.slug}`} className="btn ghost">Meri dukaan ka page dekhein</Link>
      </div>
      <label>Dukaan ka naam (English)</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <label>دکان کا نام (اردو)</label><input dir="rtl" value={f.nameUr} onChange={(e) => setF({ ...f, nameUr: e.target.value })} />
      <label>Dukaan ke bare mein (English)</label><textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Kya bechte hain, kab se, koi khaas baat" />
      <label>دکان کے بارے میں (اردو)</label><textarea dir="rtl" value={f.descriptionUr} onChange={(e) => setF({ ...f, descriptionUr: e.target.value })} />
      {isOwner && <>
        <label>Dukaan ka mobile number</label><input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" />
        <label>Dukaan ka pata</label><input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
      </>}
      <p className="muted" style={{ margin: 0 }}>Naqshe par jagah Home par hai. Waqt aur delivery, Delivery wale hisse mein.</p>
      <p><button className="btn" disabled={act.busy || f.name.trim().length < 2} onClick={save}>{act.busy ? 'Saving…' : 'Dukaan save karein'}</button></p>
      <Msg error={act.error} ok={act.ok} />
    </div></div>
  );
}

function Setup({ steps, onGo }: { steps: { key: string; done: boolean }[]; onGo: (tab: string) => void }) {
  const [open, setOpen] = useState(false);
  const left = steps.filter((x) => !x.done).length;
  if (!left) return null;
  const next = steps.find((x) => !x.done)!;
  const [nextLabel, nextTab] = SETUP_LABEL[next.key] ?? [next.key, ''];
  const pct = Math.round(((steps.length - left) / steps.length) * 100);
  return (
    <div className="card stack">
      <div className="row between"><b>Dukaan tayyar: {steps.length - left} / {steps.length}</b>
        <span>Agla kaam: {nextTab ? <a href="#" onClick={(e) => { e.preventDefault(); onGo(nextTab); }}>{nextLabel}</a> : nextLabel}</span></div>
      <div className="progress"><i style={{ width: `${pct}%` }} /></div>
      <a href="#" className="muted" onClick={(e) => { e.preventDefault(); setOpen(!open); }}>{open ? 'Chhupayein' : 'Poori list dekhein'}</a>
      {open && steps.map((x) => { const [label, tab] = SETUP_LABEL[x.key] ?? [x.key, '']; return (
        <div key={x.key} className="row" style={{ gap: 8 }}>
          <span className={`badge ${x.done ? 'green' : 'gray'}`}>{x.done ? 'Ho gaya' : 'Baqi'}</span>
          {!x.done && tab ? <a href="#" onClick={(e) => { e.preventDefault(); onGo(tab); }}>{label}</a> : <span>{label}</span>}
        </div>); })}
    </div>
  );
}

/** "Dukaan khuli hai / band hai" switch. A closed shop takes no new orders; customers see when it opens. */
function OpenSwitch({ sellerId }: { sellerId: string }) {
  const d = useApi<{ shop: { is_closed_now: boolean; opens_at: string | null; closes_at: string | null }; open: { open: boolean; opensText: string | null } }>(`/seller/${sellerId}/shop`, [sellerId]);
  const act = useAction();
  if (!d.data) return null;
  const closedNow = d.data.shop.is_closed_now;
  const open = d.data.open.open;
  return (
    <div className={`card openbar ${open ? 'isopen' : 'isclosed'}`}>
      <div><b>{open ? '🟢 Dukaan khuli hai' : '🔴 Dukaan band hai'}</b>
        <div className="muted">{open ? (d.data.shop.opens_at ? `Waqt: ${d.data.shop.opens_at} – ${d.data.shop.closes_at}` : 'Har waqt orders aa sakte hain')
          : closedNow ? 'Naye orders ruke hue hain' : `Naye orders ruke hue hain${d.data.open.opensText ? ` · khulegi: ${d.data.open.opensText}` : ''}`}</div></div>
      <button className={closedNow ? 'btn' : 'btn ghost'} disabled={act.busy} onClick={() => act.run(() => api(`/seller/${sellerId}/hours`, { method: 'PUT', body: { closedNow: !closedNow } })).then(d.reload)}>
        {closedNow ? 'Dukaan kholein' : 'Abhi band karein'}</button>
      <Msg error={act.error} />
    </div>
  );
}

function ShopHours({ sellerId }: { sellerId: string }) {
  const d = useApi<{ shop: { opens_at: string | null; closes_at: string | null; closed_days: number[] } }>(`/seller/${sellerId}/shop`, [sellerId]);
  const [f, setF] = useState<null | { allDay: boolean; opens: string; closes: string; off: number[] }>(null);
  const act = useAction();
  useEffect(() => { if (d.data && !f) { const sh = d.data.shop; setF({ allDay: !sh.opens_at, opens: sh.opens_at ?? '09:00', closes: sh.closes_at ?? '22:00', off: (sh.closed_days ?? []).map(Number) }); } }, [d.data, f]);
  if (!f) return null;
  const save = () => act.run(() => api(`/seller/${sellerId}/hours`, { method: 'PUT', body: { opensAt: f.allDay ? null : f.opens, closesAt: f.allDay ? null : f.closes, closedDays: f.off } }), 'Waqt save ho gaya');
  return (
    <div className="card stack">
      <b>🕘 Dukaan ka waqt</b>
      <label className="row" style={{ gap: 8, fontWeight: 400 }}><input type="checkbox" checked={f.allDay} onChange={(e) => setF({ ...f, allDay: e.target.checked })} /> Har waqt khuli (24 ghante)</label>
      {!f.allDay && <div className="row"><label style={{ margin: 0 }}>Khulti hai <input type="time" value={f.opens} onChange={(e) => setF({ ...f, opens: e.target.value })} style={{ width: 130 }} /></label>
        <label style={{ margin: 0 }}>Band hoti hai <input type="time" value={f.closes} onChange={(e) => setF({ ...f, closes: e.target.value })} style={{ width: 130 }} /></label></div>}
      <div><div className="muted">Chhutti ke din</div><div className="row" style={{ gap: 6 }}>{UR_DAYS.map((n, i) => (
        <button key={n} type="button" className={f.off.includes(i) ? 'btn' : 'btn ghost'} style={{ padding: '6px 10px' }}
          onClick={() => setF({ ...f, off: f.off.includes(i) ? f.off.filter((x) => x !== i) : [...f.off, i] })}>{n}</button>))}</div></div>
      <div><button className="btn" disabled={act.busy} onClick={save}>Waqt save karein</button></div>
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

/** Kamai: this week's (or month's) sales, commission and best-selling products. */
function Earnings({ sellerId }: { sellerId: string }) {
  const [days, setDays] = useState(7);
  const r = useApi<{ totals: { orders: number; sales: number; commission: number; delivered: number; cancelled: number };
    perDay: { day: string; sales: number; orders: number }[]; topProducts: { title: string; qty: number; amount: number }[] }>(`/seller/${sellerId}/report?days=${days}`, [days]);
  const max = Math.max(1, ...(r.data?.perDay ?? []).map((d) => Number(d.sales)));
  return (
    <div className="stack">
      <div className="row">{[[7, 'Is hafte'], [30, '30 din']].map(([n, l]) => <button key={n} className={days === n ? 'btn secondary' : 'btn ghost'} onClick={() => setDays(Number(n))}>{l}</button>)}</div>
      <Msg error={r.error} />
      {r.data && <>
        <div className="tiles">
          <div className="tile2 green"><b>{rs(r.data.totals.sales)}</b>Sale</div>
          <div className="tile2 blue"><b>{r.data.totals.orders}</b>Orders</div>
          <div className="tile2 orange"><b>{r.data.totals.delivered}</b>Pohanch gaye</div>
          <div className="tile2 navy"><b>{rs(r.data.totals.commission)}</b>Zahi Bazaar commission</div>
        </div>
        <div className="card"><b>Roz ki sale</b>
          <div className="bars">{r.data.perDay.map((d) => <div key={d.day} title={`${d.day}: ${rs(d.sales)}`}><i style={{ height: `${Math.max(4, Math.round(Number(d.sales) / max * 100))}%` }} /><span>{d.day.slice(8)}</span></div>)}
            {r.data.perDay.length === 0 && <span className="muted">Is dauran koi sale nahi.</span>}</div></div>
        <div className="card"><b>Sab se zyada bikne wali cheezein</b>
          {r.data.topProducts.map((p) => <div key={p.title} className="row between" style={{ padding: '6px 0', borderBottom: '1px solid var(--zb-border)' }}><span>{p.title}</span><span><b>{p.qty}</b> · {rs(p.amount)}</span></div>)}
          {r.data.topProducts.length === 0 && <p className="muted">Abhi koi nahi.</p>}</div>
      </>}
    </div>
  );
}

/** Beeps once (no sound file needed). Browsers allow it after the seller has clicked anywhere on the page. */
function beep() {
  try { const C = (window as unknown as { AudioContext: typeof AudioContext }).AudioContext; const ctx = new C(); const o = ctx.createOscillator(); const g = ctx.createGain();
    o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.2, ctx.currentTime); o.start(); o.stop(ctx.currentTime + 0.4); } catch { /* no sound */ }
}

function ShopLocation({ seller, onSaved }: { seller: Mine; onSaved: () => void }) {
  const [edit, setEdit] = useState(false);
  const [loc, setLoc] = useState<Point | null>(null);
  const act = useAction();
  const save = () => loc && act.run(() => api(`/seller/${seller.id}/location`, { method: 'PUT', body: loc }), 'Dukaan ki jagah mehfooz').then((r) => { if (r) { setEdit(false); setLoc(null); onSaved(); } });
  return (
    <div className="card stack">
      <div className="row between"><b>Dukaan naqshe par</b>
        {!edit && <button type="button" className="btn ghost" onClick={() => setEdit(true)}>{seller.latitude != null ? 'Jagah badlein' : 'Jagah lagayein'}</button>}</div>
      <MapLink p={seller} label="Shop on map" />
      {edit && <>
        <LocationPicker value={loc} onChange={setLoc} />
        <div className="row"><button type="button" className="btn" disabled={!loc || act.busy} onClick={save}>Jagah save karein</button>
          <button type="button" className="btn ghost" onClick={() => { setEdit(false); setLoc(null); }}>Cancel</button></div>
      </>}
      <Msg error={act.error} ok={act.ok} />
    </div>
  );
}

/** `official`: the owner's own shop inside the admin side. Everything works the same, only that one shop is shown. */
export default function SellerCenter({ official = false }: { official?: boolean }) {
  const [authed, setAuthed] = useState<boolean | null>(null);
  // the open part is in the address, so the bar at the bottom, a notification and the back button all agree
  const query = useSearchParams(), asked = query.get('tab') ?? '', tab = asked in TAB_LABEL ? asked : 'dashboard', chatId = query.get('chat');
  const setTab = (t: string, chatNo?: string | null) => { window.history.pushState(null, '', `?tab=${t}${chatNo ? `&chat=${chatNo}` : ''}`); window.scrollTo(0, 0); };
  const setChatId = (id: string | null) => setTab('chat', id);
  const [sel, setSel] = useState<string | null>(null) , chat = useFlagOn('chat'), off = useFlags();
  useEffect(() => setAuthed(isLoggedIn()), []);
  const mine = useApi<{ sellers: Mine[] }>(authed ? '/seller/mine' : null, [authed]);
  const shops = (mine.data?.sellers ?? []).filter((s) => !official || (s as Mine & { official?: boolean }).official);
  const seller = shops.find((s) => s.id === sel) ?? shops[0];
  const dash = useApi<{ counts: Record<string, number>; lowStock: number; balances: Record<string, number>; commission: Record<string, unknown> }>(seller?.status === 'approved' ? `/seller/${seller.id}/dashboard` : null, [seller?.id]);
  const setup = useApi<{ steps: { key: string; done: boolean }[] }>(seller ? `/seller/${seller.id}/setup` : null, [seller?.id, tab]);
  // new-order alert: checks every 30 seconds while the Seller Center is open
  const [newOrders, setNewOrders] = useState<number | null>(null), [unread, setUnread] = useState(0);
  const [alertMsg, setAlertMsg] = useState<string | null>(null);
  useEffect(() => {
    if (!seller || seller.status !== 'approved') return;
    let last: number | null = null;
    const check = () => api<{ counts: { new_orders: number; unread_chats?: number } }>(`/seller/${seller.id}/dashboard`).then((r) => {
      const n = r.counts?.new_orders ?? 0; setUnread(r.counts?.unread_chats ?? 0);
      if (last !== null && n > last) { beep(); setAlertMsg(`${n - last} new order${n - last > 1 ? 's' : ''}! Open Orders to accept.`); if (document.hidden) document.title = '(New order) Zahi Bazaar'; }
      last = n; setNewOrders(n);
    }).catch(() => {});
    check();
    const stop = every(check, 30_000, 120_000);   // in the background the phone's own notification rings first
    const vis = () => { if (!document.hidden) document.title = 'Zahi Bazaar'; };
    document.addEventListener('visibilitychange', vis);
    return () => { stop(); document.removeEventListener('visibilitychange', vis); };
  }, [seller?.id, seller?.status]);
  if (authed === false) return <WorkDoor kind="seller" />;
  if (!mine.data) return <Msg error={mine.error} />;
  if (!seller) return official ? <div className="alert info">Is account ko Official Store chalane ki ijazat nahi (official_store.manage).</div> : <><Register onDone={mine.reload} /><WorkBar kind="seller" /></>;
  const approved = seller.status === 'approved';
  const tabs = ['dashboard', 'orders', ...(chat && approved ? ['chat'] : []), 'products', 'shop', 'delivery', 'documents', ...(approved ? ['offers', 'earnings', 'money', 'returns', 'coupons', 'reviews', 'team'] : [])].filter((t) => !({ coupons: 'coupons', team: 'seller_team' } as Record<string, string>)[t] || off(({ coupons: 'coupons', team: 'seller_team' } as Record<string, string>)[t]));
  const owner = (seller as Mine & { myRoles?: string[] }).myRoles?.includes('seller_owner') ?? true;
  return (
    <div className={`stack seller3${tab === 'dashboard' ? '' : ' intab'}`}>
      {!official && <WorkBar kind="seller" orders={newOrders} chats={unread} />}
      <div className="row between">
        <div><div className="muted">{official ? 'Meri apni dukaan' : 'Assalam o Alaikum'}</div><h1 style={{ margin: 0 }}>{official ? 'Products, orders aur kamai' : seller.business_name}</h1></div>
        {shops.length > 1 && <select style={{ width: 'auto' }} value={seller.id} onChange={(e) => setSel(e.target.value)}>{shops.map((s) => <option key={s.id} value={s.id}>{s.business_name}</option>)}</select>}</div>
      {!approved && <div className="alert info">Status: <b>{STATUS_LABEL[seller.status] ?? seller.status.replaceAll('_', ' ')}</b>. {seller.rejection_reason ?? (seller.status === 'pending_verification' ? 'Neeche apne documents upload karein. Zahi Bazaar check kar ke aap ki dukaan approve karega.' : '')}</div>}
      {['pending_verification', 'rejected'].includes(seller.status) && <><Documents sellerId={seller.id} compact /><Agreement key={seller.id} sellerId={seller.id} onSigned={setup.reload} /></>}
      {approved && !official && tab === 'dashboard' && setup.data?.steps.some((s) => s.key === 'agreement' && !s.done) && <div className="alert info row between"><span>Zahi Bazaar ka agreement parh kar dastkhat karein.</span><button type="button" className="btn sm" onClick={() => setTab('documents')}>Kholein</button></div>}
      {seller.new_orders_restricted && <div className="alert err">Naye orders ruke hue hain: {seller.restriction_reason}</div>}
      {alertMsg && <div className="alert ok row between" role="status"><span>{alertMsg}</span><span className="row" style={{ gap: 6 }}>
        <button className="btn" onClick={() => { setTab('orders'); setAlertMsg(null); }}>Orders kholein</button><button className="btn ghost" onClick={() => setAlertMsg(null)}>Band karein</button></span></div>}
      {setup.data && tab === 'dashboard' && !(seller as Mine & { official?: boolean }).official && <Setup steps={setup.data.steps} onGo={setTab} />}
      {approved && tab === 'dashboard' && <PushCard ur={false} shop />}
      {approved && tab === 'dashboard' && dash.data && (
        <div className="tiles">
          <a href="#" className="tile2 red" onClick={(e) => { e.preventDefault(); setTab('orders'); }}><b>{dash.data.counts.new_orders ?? 0}</b>Naye orders</a>
          <a href="#" className="tile2 orange" onClick={(e) => { e.preventDefault(); setTab('orders'); }}><b>{dash.data.counts.in_progress ?? 0}</b>Chal rahe orders</a>
          <a href="#" className="tile2 blue" onClick={(e) => { e.preventDefault(); setTab('products'); }}><b>{dash.data.counts.products_live ?? 0}</b>Live products{dash.data.lowStock ? ` · ${dash.data.lowStock} kam stock` : ''}</a>
          <a href="#" className="tile2 green" onClick={(e) => { e.preventDefault(); setTab('earnings'); }}><b>{rs(Number(dash.data.counts.sales_today ?? 0))}</b>Aaj ki sale</a>
        </div>
      )}
      <div className="sgrid" role="tablist">{tabs.map((t) => <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
        <span className="aico"><Icon name={TAB_ICON[t]} /></span>{TAB_LABEL[t]}{t === 'orders' && newOrders ? <span className="acount">{newOrders}</span> : t === 'chat' && unread ? <span className="acount">{unread}</span> : null}</button>)}</div>
      {tab === 'dashboard' && <>
        {approved && <OpenSwitch sellerId={seller.id} />}
        <ShopLocation seller={seller} onSaved={mine.reload} />
        {dash.data ? <div className="kpi">
          {Object.entries(dash.data.balances ?? {}).map(([k, v]) => <div key={k} className="card">{DASH_LABEL[k] ?? k.replaceAll('_', ' ')}<b>{rs(v)}</b></div>)}
          <div className="card">{DASH_LABEL.sales_30d}<b>{rs(Number(dash.data.counts.sales_30d ?? 0))}</b></div>
        </div> : !approved && <p className="muted">Dukaan approve hone ke baad yahan hisaab dikhega.</p>}
      </>}
      {tab === 'chat' && approved && (chatId ? <ChatRoom key={chatId} id={chatId} ur={false} onBack={() => setChatId(null)} /> : <ChatList key={seller.id} sellerId={seller.id} ur={false} onOpen={setChatId} />)}
      {tab === 'products' && <SellerProducts sellerId={seller.id} own={official} />}
      {tab === 'orders' && <SellerOrders sellerId={seller.id} shopName={(seller as Mine & { store_name?: string }).store_name ?? seller.business_name} next={NEXT} label={ORDER_STATUS} action={ACTION_LABEL} />}
      {tab === 'delivery' && <Delivery sellerId={seller.id} onSaved={setup.reload} />}
      {tab === 'shop' && <><MyShop sellerId={seller.id} isOwner={(seller as Mine & { myRoles?: string[] }).myRoles?.includes('seller_owner') ?? true} onSaved={mine.reload} />
        {approved && <ShopHours sellerId={seller.id} />}</>}
      {tab === 'documents' && !['pending_verification', 'rejected'].includes(seller.status) && <>{!official && <Agreement key={seller.id} sellerId={seller.id} onSigned={setup.reload} />}<Documents sellerId={seller.id} /></>}
      {tab === 'offers' && approved && <><SellerBulk sellerId={seller.id} /><SellerDeals sellerId={seller.id} /></>}
      {tab === 'earnings' && approved && <Earnings sellerId={seller.id} />}
      {tab === 'returns' && <SellerReturns sellerId={seller.id} />}
      {tab === 'money' && <SellerMoney sellerId={seller.id} owner={owner} />}
      {tab === 'coupons' && <SellerCoupons sellerId={seller.id} owner={owner} />}
      {tab === 'reviews' && <SellerReviews sellerId={seller.id} />}
      {tab === 'team' && <SellerTeam sellerId={seller.id} owner={owner} />}
    </div>
  );
}
