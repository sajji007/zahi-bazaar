'use client';
// Money desk: who must be paid, who owes commission, cash with riders and couriers, and the balance check of the books.
import { useState } from 'react';
import { api, rs } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason, ReauthBox } from '@/components/admin';
import { MonthMoney, PayAccounts, RiderPay, WAY } from '@/components/MoneyTabs';
import { Statement } from '@/components/Statement';
import { Controls } from '@/components/Controls';
import { openPrivate } from '@/lib/private-file';
import { day, F, None, Scroll, Tabs, toPaisa } from '@/components/form';

type Shop = { id: string; business_name: string; payable: number; commission_owed: number; new_orders_restricted: boolean };
type Settle = { id: string; business_name: string; status: string; netted_amount: number; payout_amount: number; payout_reference: string | null; created_at: string; paid_at: string | null; created_by_name: string | null };
type Adj = { id: string; account_code: string; counter_account_code: string; amount: number; direction: string; reason: string; status: string; requested_by_name: string };
type Desk = { shops: Shop[]; settlements: Settle[]; riders: { id: string; full_name: string; phone: string; cash_held: number }[]; couriers: { id: string; name: string; receivable: number; late: boolean }[]; adjustments: Adj[]; courierDays: number };
type Pay = { id: string; business_name: string; amount: number; method: string; reference: string | null; status: string; created_at: string; receipt_key: string | null; note: string | null; same_reference: string | null };
const ST: Record<string, [string, string]> = { draft: ['Dena baqi', 'orange'], approved: ['Dena baqi', 'orange'], paid: ['De diya', 'green'], cancelled: ['Mansookh', 'gray'] };

export default function Finance() {
  const [tab, setTab] = useState('shops');
  const desk = useApi<Desk>('/admin/finance/desk');
  const pays = useApi<{ payments: Pay[] }>('/admin/finance/commission-payments');
  const ov = useApi<{ trialBalance: { debit: number; credit: number }; accounts: { code: string; name: string; debit: number; credit: number }[] }>('/admin/finance/overview');
  const bank = useApi<{ payments: { id: string; amount: number; status: string; provider_ref: string | null; sub_number: string; customer: string | null; customer_phone: string | null }[] }>('/admin/finance/bank-transfers');
  const act = useAction(); const d = desk.data, tb = ov.data?.trialBalance;
  const reload = () => { desk.reload(); pays.reload(); ov.reload(); bank.reload(); };
  const go = (fn: () => Promise<unknown>, ok: string) => act.run(fn, ok).then((r) => { if (r) reload(); });
  const waiting = d?.settlements.filter((s) => ['draft', 'approved'].includes(s.status)).length, sub = pays.data?.payments.filter((p) => p.status === 'submitted').length;
  const [ad, setAd] = useState({ account: '', counter: 'platform:adjustments', amount: '', direction: 'debit', reason: '' });
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Finance</h1>
      {tb && <div className={`alert ${tb.debit === tb.credit ? 'ok' : 'err'}`}>{tb.debit === tb.credit ? 'Hisab barabar hai.' : 'HISAB BARABAR NAHI. Foran dekhein.'} <span className="muted">({rs(tb.debit)} / {rs(tb.credit)})</span></div>}
      <Msg error={desk.error ?? act.error} ok={act.ok} />
      <Tabs on={tab} pick={setTab} items={[['shops', 'Dukaanein'], ['settle', 'Payout', waiting], ['pays', 'Commission payments', sub], ['where', 'Commission kahan aaye'], ['month', 'Kharcha aur munafa'], ['sheet', 'Balance sheet'], ['bank', 'Bank transfer', bank.data?.payments.length], ['cash', 'Rider aur courier ka cash'], ['rider', 'Rider ki ujrat'], ['adjust', 'Durusti', d?.adjustments.filter((a) => a.status === 'requested').length], ['accounts', 'Tamam khate']]} />
      {tab === 'shops' && <><Scroll><table><thead><tr><th>Dukaan</th><th>Hum ne dena hai</th><th>Commission lena hai</th><th></th></tr></thead><tbody>
        {d?.shops.map((s) => <tr key={s.id}><td>{s.business_name} {s.new_orders_restricted && <span className="badge red">naye orders band</span>}</td><td>{rs(s.payable)}</td><td>{rs(s.commission_owed)}</td>
          <td>{s.payable > 0 && <button className="btn secondary sm" disabled={act.busy} onClick={() => go(() => api('/admin/finance/settlements', { method: 'POST', body: { sellerId: s.id } }), 'Payout tayar hai. "Payout" mein dekhein.')}>Payout banayein</button>}</td></tr>)}</tbody></table></Scroll>
        {d && !d.shops.length && <None>Kisi dukaan ka hisab baqi nahi.</None>}</>}
      {tab === 'settle' && <><p className="muted">Paise aap khud bank ya wallet se bhejte hain; yahan sirf likha jata hai. Hafta-war payout khud tayar hota hai. Jo payout kisi ne khud banaya ho, usay doosra shakhs hi &quot;de diya&quot; kar sakta hai, jab tak neeche wala switch On hai.</p>
        {d?.settlements.map((s) => <div key={s.id} className="card row between"><span><b>{s.business_name}</b> · {rs(s.payout_amount)} <span className={`badge ${ST[s.status]?.[1]}`}>{ST[s.status]?.[0]}</span><br />
          <small className="muted">{day(s.created_at)} · {s.created_by_name ?? 'khud tayar hua'}{s.netted_amount > 0 ? ` · ${rs(s.netted_amount)} commission kata` : ''}{s.payout_reference ? ` · ${s.payout_reference}` : ''}</small></span>
          {['draft', 'approved'].includes(s.status) && <span className="row"><button className="btn sm" disabled={act.busy} onClick={() => { const reference = prompt('Bank ya wallet ka reference number'); if (reference) go(() => api(`/admin/finance/settlements/${s.id}/pay`, { method: 'POST', body: { reference } }), 'Likh liya: de diya'); }}>De diya</button>
            <button className="btn ghost sm red" onClick={() => { const reason = askReason('payout mansookh'); if (reason) go(() => api(`/admin/finance/settlements/${s.id}/cancel`, { method: 'POST', body: { reason } }), 'Mansookh'); }}>Mansookh</button></span>}</div>)}
        {d && !d.settlements.length && <None>Abhi koi payout nahi.</None>}<Controls flags={['second_approval']} /></>}
      {tab === 'pays' && <>{pays.data?.payments.map((p) => <div key={p.id} className="card row between"><span><b>{p.business_name}</b> · {rs(p.amount)}<br /><small className="muted">{day(p.created_at)} · {WAY[p.method] ?? p.method}{p.reference ? ` · ${p.reference}` : ''} · {p.status === 'submitted' ? 'check karni hai' : p.status === 'verified' ? 'mil gayi' : `nahi mili${p.note ? `: ${p.note}` : ''}`}{p.receipt_key ? '' : ' · raseed nahi lagayi'}</small>{p.same_reference && <><br /><span className="badge red">Yahi transaction number pehle bhi: {p.same_reference}</span></>}</span>
        {p.receipt_key && <button className="btn ghost sm" onClick={() => act.run(() => openPrivate(p.receipt_key!))}>Raseed dekhein</button>}{p.status === 'submitted' && <span className="row"><button className="btn sm" onClick={() => go(() => api(`/admin/finance/commission-payments/${p.id}/verify`, { method: 'POST', body: { accept: true } }), 'Payment mil gayi')}>Mil gayi</button>
          <button className="btn ghost sm red" onClick={() => { const note = askReason('payment nahi mili'); if (note) go(() => api(`/admin/finance/commission-payments/${p.id}/verify`, { method: 'POST', body: { accept: false, note } }), 'Wapas bhej di'); }}>Nahi mili</button></span>}</div>)}
        {pays.data && !pays.data.payments.length && <None>Kisi dukaan ne abhi commission ki payment nahi bheji.</None>}</>}
      {tab === 'pays' && <Controls flags={['commission_receipt_required', 'payment_ref_check']} />}
      {tab === 'sheet' && <Statement />}{tab === 'where' && <PayAccounts />}{tab === 'rider' && <RiderPay onDone={reload} />}{tab === 'month' && <MonthMoney onDone={ov.reload} />}
      {tab === 'bank' && <>{bank.data?.payments.map((p) => <div key={p.id} className="card row between"><span><b>{p.sub_number}</b> · {rs(p.amount)}<br /><small className="muted">{p.customer} {p.customer_phone} · {p.provider_ref ? `raseed ${p.provider_ref}` : 'raseed number abhi nahi likha'}</small></span>
        {p.status === 'paid' ? <button className="btn sm" onClick={() => go(() => api(`/admin/finance/bank-transfers/${p.id}`, { method: 'POST', body: { action: 'refunded' } }), 'Raqam wapas likh li')}>Order mansookh tha: raqam wapas kar di</button> : <button className="btn sm" onClick={() => { if (confirm(`Apne bank mein dekh liya ke ${rs(p.amount)} aa gaye?`)) go(() => api(`/admin/finance/bank-transfers/${p.id}`, { method: 'POST', body: { action: 'received' } }), 'Raqam mil gayi. Dukaan ab order qabool kar sakti hai.'); }}>Raqam aa gayi</button>}</div>)}
        {bank.data && !bank.data.payments.length && <None>Koi bank transfer baqi nahi.</None>}</>}
      {tab === 'cash' && <><h3>Riders</h3>{d?.riders.map((r) => <div key={r.id} className="card row between"><span><b>{r.full_name}</b> · {rs(r.cash_held)}<br /><small className="muted">{r.phone}</small></span>
        {r.cash_held > 0 && <button className="btn sm" onClick={() => { const v = toPaisa(prompt('Rider ne kitne rupay jama karaye?', String(r.cash_held / 100)) ?? ''); if (v) go(() => api('/admin/finance/rider-handover', { method: 'POST', body: { riderId: r.id, amount: v } }), 'Cash mil gaya'); }}>Cash mila</button>}</div>)}
        {d && !d.riders.length && <None>Koi rider nahi.</None>}
        <h3>Courier</h3>{d?.couriers.map((x) => <div key={x.id} className="card row between"><span><b>{x.name}</b> · {rs(x.receivable)} lena hai {x.late && <span className="badge red">{d.courierDays} din se zyada</span>}</span>
          {x.receivable > 0 && <button className="btn sm" onClick={() => { const v = toPaisa(prompt('Courier ne kitne rupay bheje?', String(x.receivable / 100)) ?? ''); const reference = v ? prompt('Reference number') : null; if (v && reference) go(() => api('/admin/finance/courier-remittance', { method: 'POST', body: { providerId: x.id, amount: v, reference } }), 'Courier ki raqam likh li'); }}>Raqam mili</button>}</div>)}</>}
      {tab === 'adjust' && <><p className="muted">Hisab ki ghalti mitai nahi jati; ek durusti likhi jati hai, aur usay doosra shakhs manzoor karta hai (neeche ke switch se band ho sakta hai).</p>
        <form className="card row" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); go(() => api('/admin/finance/adjustments', { method: 'POST', body: { ...ad, amount: toPaisa(ad.amount) } }), 'Durusti manzoori ke liye bhej di'); }}>
          <F label="Khata" w={260}><input required list="acc" value={ad.account} onChange={(e) => setAd({ ...ad, account: e.target.value })} /></F><F label="Muqabil khata" w={260}><input required list="acc" value={ad.counter} onChange={(e) => setAd({ ...ad, counter: e.target.value })} /></F>
          <datalist id="acc">{ov.data?.accounts.map((a) => <option key={a.code} value={a.code}>{a.name}</option>)}</datalist>
          <F label="Rs" w={110}><input required inputMode="decimal" value={ad.amount} onChange={(e) => setAd({ ...ad, amount: e.target.value })} /></F><F label="Taraf" w={110}><select value={ad.direction} onChange={(e) => setAd({ ...ad, direction: e.target.value })}><option value="debit">Debit</option><option value="credit">Credit</option></select></F>
          <F label="Wajah" w={260}><input required minLength={5} value={ad.reason} onChange={(e) => setAd({ ...ad, reason: e.target.value })} /></F><button className="btn secondary" disabled={!toPaisa(ad.amount)}>Bhejein</button></form>
        {d?.adjustments.map((a) => <div key={a.id} className="card row between"><span><b>{rs(a.amount)}</b> · {a.direction} {a.account_code} <span className="badge gray">{a.status}</span><br /><small className="muted">{a.reason} · {a.requested_by_name}</small></span>
          {a.status === 'requested' && <span className="row"><button className="btn sm" onClick={() => go(() => api(`/admin/finance/adjustments/${a.id}/decision`, { method: 'POST', body: { approve: true } }), 'Manzoor')}>Manzoor</button><button className="btn ghost sm red" onClick={() => go(() => api(`/admin/finance/adjustments/${a.id}/decision`, { method: 'POST', body: { approve: false } }), 'Radd')}>Radd</button></span>}</div>)}<Controls flags={['second_approval']} /></>}
      {tab === 'accounts' && <Scroll><table><thead><tr><th>Khata</th><th>Debit</th><th>Credit</th></tr></thead><tbody>{ov.data?.accounts.map((a) => <tr key={a.code}><td>{a.name}<div className="muted">{a.code}</div></td><td>{rs(a.debit)}</td><td>{rs(a.credit)}</td></tr>)}</tbody></table></Scroll>}
      {!['where', 'rider', 'month', 'sheet'].includes(tab) && <ReauthBox />}
    </div>
  );
}
