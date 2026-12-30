'use client';
// The rider's work: on duty or not, one card per delivery with one clear next step, and the cash in hand. Before that: applying.
import { useEffect, useRef, useState } from 'react';
import { api, isLoggedIn, rs } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { Icon } from '@/components/icons';
import { PushCard } from '@/components/PushCard';
import { WorkBar, WorkDoor } from '@/components/WorkDoor';
import { Msg, useAction, useApi } from '@/components/ui';
import { useFlag } from '@/lib/flags';
import { every } from '@/lib/tick';

type A = { order_id?: string; id: string; status: string; cod_amount: number; sub_number: string; store_name: string; store_phone: string | null; pickup_address: string | null; store_lat: string | null; store_lng: string | null;
  items: { title: string; qty: number }[]; drop_address: { recipientName?: string; phone?: string; line1?: string; landmark?: string; areaName?: string; cityName?: string; latitude?: number; longitude?: number } };
type Me = { rider: { is_available: boolean; full_name: string; city_name: string }; cashInHand: number; today: { done: number; failed: number }; pay?: { owed: number; each: number } | null; cashLimit?: number | null };
const WHY: [string, string][] = [['customer_unreachable', 'Phone nahi uthaya'], ['customer_not_home', 'Ghar par nahi'], ['customer_refused', 'Lene se inkaar'], ['wrong_address', 'Pata ghalat'], ['damaged', 'Saman kharab'], ['other', 'Koi aur wajah']];
const map = (q: string) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;

export default function Rider() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  useEffect(() => { const f = () => setAuthed(isLoggedIn()); f(); window.addEventListener('zb-auth', f); return () => window.removeEventListener('zb-auth', f); }, []);
  const st = useApi<{ rider: string | null; application: { status: string; reason: string | null; city_name: string } | null }>(authed ? '/rider/apply' : null, [authed]);
  if (authed === false) return <WorkDoor kind="rider" />;
  if (!st.data) return <Msg error={st.error} />;
  if (st.data.rider === 'active') return <Work />;
  return <div className="stack narrow workpage">{st.data.rider ? <div className="card stack"><h1>Aap ka kaam ruka hua hai</h1><p>Zahi Bazaar ne filhal aap ka rider account rok rakha hai. Madad ke liye "Aur" kholein.</p></div>
    : st.data.application?.status === 'pending' ? <div className="card stack"><h1>Darkhwast mil gayi</h1><p>{st.data.application.city_name} ke liye aap ki darkhwast check ho rahi hai. Jawab isi app mein aayega.</p><button type="button" className="btn ghost" onClick={st.reload}>Dobara dekhein</button></div>
    : <Apply no={st.data.application?.reason ?? null} done={st.reload} />}<WorkBar kind="rider" /></div>;
}

function Apply({ no, done }: { no: string | null; done: () => void }) {
  const cities = useApi<{ cities: { id: string; name_en: string; launch_state: string }[] }>('/cities'), act = useAction(), open = useFlag('rider_registration');
  const [f, setF] = useState({ cityId: '', vehicle: 'Motorcycle', note: '' }), [pics, setPics] = useState<{ front?: File; back?: File }>({}), [url, setUrl] = useState<{ front?: string; back?: string }>({});
  if (!open) return <div className="card stack"><h1>Abhi naye rider nahi liye ja rahe</h1><p>Thore din baad dobara dekhein.</p></div>;
  const pick = (k: 'front' | 'back') => (e: React.ChangeEvent<HTMLInputElement>) => { const x = e.target.files?.[0]; if (!x) return; setPics({ ...pics, [k]: x }); setUrl({ ...url, [k]: URL.createObjectURL(x) }); };
  return <form className="card stack" onSubmit={(e) => { e.preventDefault(); act.run(async () => { const a = await uploadFile(pics.front!, 'rider_document'), b = await uploadFile(pics.back!, 'rider_document'); await api('/rider/apply', { method: 'POST', body: { cityId: f.cityId, vehicle: f.vehicle, idFront: a.key, idBack: b.key, note: f.note || undefined } }); done(); }); }}>
    <h1>Rider banein</h1>{no && <div className="alert err">Pichli darkhwast manzoor nahi hui: {no}</div>}
    <label htmlFor="r-c">Kis sheher mein kaam karenge?</label><select id="r-c" required value={f.cityId} onChange={(e) => setF({ ...f, cityId: e.target.value })}><option value="">Chunein</option>{cities.data?.cities.filter((c) => ['soft_launch', 'active'].includes(c.launch_state)).map((c) => <option key={c.id} value={c.id}>{c.name_en}</option>)}</select>
    <label htmlFor="r-v">Sawari</label><select id="r-v" value={f.vehicle} onChange={(e) => setF({ ...f, vehicle: e.target.value })}>{[['Motorcycle', 'Motorcycle'], ['Rickshaw', 'Rickshaw'], ['Bicycle', 'Cycle'], ['Car', 'Gaari'], ['Walking', 'Paidal']].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    <b>Shanakhti card</b><div className="idpics">{(['front', 'back'] as const).map((k) => <label key={k} className="addpic wide">{url[k] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={url[k]} alt="" /> : <Icon name="image" size={28} />}<span>{k === 'front' ? 'Samne wali taraf' : 'Pichli taraf'}</span><input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick(k)} /></label>)}</div>
    <p className="muted">Yeh tasveerein sirf aap aur Zahi Bazaar ka daftar dekh sakta hai.</p>
    <label htmlFor="r-n">Kuch kehna ho (zaroori nahi)</label><input id="r-n" maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
    <Msg error={act.error} /><button className="btn big wide" disabled={act.busy || !f.cityId || !pics.front || !pics.back}>{act.busy ? 'Bheja ja raha hai…' : 'Darkhwast bhejein'}</button></form>;
}

function Work() {
  const me = useApi<Me>('/rider/me'), list = useApi<{ assignments: A[] }>('/rider/assignments'), act = useAction(), [step, setStep] = useState<{ id: string; what: 'code' | 'why' } | null>(null), [code, setCode] = useState('');
  const again = useRef(() => {}); again.current = () => { me.reload(); list.reload(); };
  useEffect(() => every(() => again.current(), 30_000), []);
  const go = (path: string, ok: string, body?: object) => act.run(() => api(path, { method: 'POST', body }), ok).then((r) => { if (r) { setStep(null); setCode(''); } again.current(); });
  if (!me.data) return <Msg error={me.error} />;
  const on = me.data.rider.is_available, jobs = list.data?.assignments ?? [];
  return <div className="stack narrow workpage">
    <div className={`card duty${on ? ' on' : ''}`}><div><b>{on ? 'Aap duty par hain' : 'Duty band hai'}</b><small>{me.data.rider.full_name}, {me.data.rider.city_name}</small></div><button type="button" role="switch" aria-checked={on} className="btn big" disabled={act.busy} onClick={() => go('/rider/availability', on ? 'Duty band' : 'Duty shuru', { available: !on })}>{on ? 'Duty band karein' : 'Duty shuru karein'}</button></div>
    <div className="rtiles"><div><b>{rs(me.data.cashInHand)}</b><small>Mere paas cash</small></div><div><b>{me.data.today.done}</b><small>Aaj pohanchaye</small></div><div><b>{jobs.length}</b><small>Baqi kaam</small></div></div>
    {me.data.pay && <p className="muted">Meri ujrat baqi: <b>{rs(me.data.pay.owed)}</b> ({rs(me.data.pay.each)} fi delivery)</p>}
    {me.data.cashLimit != null && me.data.cashInHand >= me.data.cashLimit && <div className="alert err">Aap ke paas {rs(me.data.cashInHand)} cash hai. Jama karane ke baad naya kaam milega.</div>}
    <PushCard ur={false} shop /><Msg error={act.error ?? list.error} ok={act.ok} />
    {list.data && !jobs.length && <div className="card stack"><h2>Abhi koi kaam nahi</h2><p className="muted">{on ? 'Naya kaam milte hi phone bajega aur yahan nazar aayega.' : 'Kaam lene ke liye duty shuru karein.'}</p></div>}
    {jobs.map((a) => { const same = a.order_id ? jobs.filter((x) => x.order_id === a.order_id) : [a], d = a.drop_address, got = a.status !== 'assigned', where = [d.line1, d.areaName, d.landmark].filter(Boolean).join(', '); return <article key={a.id} className="card stack job">
      {same.length > 1 && <div className="alert info">Aik hi gahak, {same.length} dukaanein ({same.indexOf(a) + 1} / {same.length}). Pehle sab dukaanon se saman uthayein, phir gahak ke paas jayein.</div>}
      <div className="row between"><b>{a.sub_number}</b><span className={`badge ${got ? 'orange' : 'red'}`}>{got ? 'Gahak ke paas jana hai' : 'Dukaan se uthana hai'}</span></div>
      <div className={`stop${got ? ' past' : ''}`}><span className="aico"><Icon name="shop" /></span><div><b>{a.store_name}</b><small>{a.pickup_address}</small></div><div className="row">{a.store_phone && <a className="btn ghost sm" href={`tel:${a.store_phone}`}><Icon name="phone" size={17} /> Call</a>}<a className="btn ghost sm" target="_blank" rel="noopener noreferrer" href={map(a.store_lat ? `${a.store_lat},${a.store_lng}` : `${a.store_name}, ${a.pickup_address ?? me.data!.rider.city_name}`)}><Icon name="pin" size={17} /> Naqsha</a></div></div>
      <div className="stop"><span className="aico"><Icon name="user" /></span><div><b>{d.recipientName}</b><small>{where}</small></div><div className="row">{d.phone && <a className="btn ghost sm" href={`tel:${d.phone}`}><Icon name="phone" size={17} /> Call</a>}<a className="btn ghost sm" target="_blank" rel="noopener noreferrer" href={map(d.latitude ? `${d.latitude},${d.longitude}` : `${where}, ${me.data!.rider.city_name}`)}><Icon name="pin" size={17} /> Naqsha</a></div></div>
      <ul className="jitems">{a.items.map((i, k) => <li key={k}><b>{i.qty} ×</b> {i.title}</li>)}</ul>
      <div className="collect"><span>{a.cod_amount > 0 ? 'Gahak se lene hain' : 'Paise mil chuke hain'}</span><b>{rs(a.cod_amount)}</b></div>
      {!got ? <button type="button" className="btn big wide" disabled={act.busy} onClick={() => go(`/rider/assignments/${a.id}/picked-up`, 'Saman utha liya')}>Saman utha liya</button>
        : step?.id === a.id && step.what === 'code' ? <form className="stack" onSubmit={(e) => { e.preventDefault(); go(`/rider/assignments/${a.id}/delivered`, 'Pohancha diya', { code }); }}><label htmlFor={`c${a.id}`}>Gahak se 4 hindson ka code poochein</label><input id={`c${a.id}`} className="otp" inputMode="numeric" maxLength={8} autoFocus value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} /><button className="btn big wide" disabled={act.busy || code.length < 4}>De diya</button><button type="button" className="btn ghost" onClick={() => setStep(null)}>Wapas</button></form>
        : step?.id === a.id ? <div className="stack"><b>Kyun nahi diya?</b><div className="row">{WHY.map(([k, l]) => <button key={k} type="button" className="btn ghost" disabled={act.busy} onClick={() => go(`/rider/assignments/${a.id}/failed`, 'Likh liya. Saman dukaan ko wapas dein.', { reason: k })}>{l}</button>)}</div><button type="button" className="btn ghost" onClick={() => setStep(null)}>Wapas</button></div>
        : <><button type="button" className="btn big wide" onClick={() => { setCode(''); setStep({ id: a.id, what: 'code' }); }}>Gahak ko de diya</button><button type="button" className="btn ghost" onClick={() => setStep({ id: a.id, what: 'why' })}>Nahi de saka</button></>}
    </article>; })}
    {me.data.cashInHand > 0 && <p className="muted">Yeh cash rozana Zahi Bazaar ke daftar mein jama karayein.</p>}
    <WorkBar kind="rider" orders={jobs.length} /></div>;
}
