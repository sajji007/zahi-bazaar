'use client';
// Finance: the balance sheet at the end of a month and the cash that came and went in it. Everything is read from the books, nothing is typed.
import { useState } from 'react';
import { rs } from '@/lib/api';
import { Controls } from './Controls';
import { F } from './form';
import { Msg, useApi } from './ui';

type L = { code: string; name: string; amount: number }[];
type D = { month: string; assets: L; liabilities: L; equity: L; profit: number; totals: { assets: number; liabilities: number; equity: number }; balanced: boolean; cash: { opening: number; closing: number; flow: { kind: string; in: number; out: number }[] } };
const KIND: Record<string, string> = { commission_payment: 'Dukaanon ne commission di', rider_handover: 'Rider ne cash jama kiya', courier_remittance: 'Courier ne cash bheja', settlement_payout: 'Dukaanon ko payout', refund_paid: 'Gahak ko raqam wapas', platform_expense: 'Kharcha',
  rider_payout: 'Riders ko ujrat', reversal: 'Mansookh ki hui entries', adjustment: 'Durusti', official_expense: 'Official Store ka kharcha', supplier_payment: 'Supplier ko raqam', official_sale: 'Official Store ki sale', official_refund: 'Official Store ka refund', order_delivered: 'Pohanche hue orders', courier_cost: 'Courier ka kharcha' };
const money = (n: number) => (n < 0 ? `−${rs(-n)}` : rs(n));
const Box = ({ title, rows, total }: { title: string; rows: L; total: number }) => <div className="card"><h3 style={{ marginTop: 0 }}>{title}</h3>{rows.map((r) => <div key={r.code} className="row between" style={{ padding: '6px 0' }}><span>{r.name}</span><b>{money(r.amount)}</b></div>)}{!rows.length && <p className="muted">Kuch nahi</p>}
  <div className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><b>Kul</b><b>{money(total)}</b></div></div>;
export function Statement() {
  const now = new Date(Date.now() + 5 * 3600_000).toISOString().slice(0, 7), [m, setM] = useState(now), l = useApi<D>(`/admin/finance/statement?month=${m}`, [m]), d = l.data;
  return <div className="stack"><F label="Mahina" w={190}><input type="month" value={m} max={now} onChange={(e) => e.target.value && setM(e.target.value)} /></F><Msg error={l.error} />
    {d && <><div className={`alert ${d.balanced ? 'ok' : 'err'}`}>{d.balanced ? 'Balance sheet barabar hai: jo hamare paas hai = jo dena hai + apna hissa.' : 'BALANCE SHEET BARABAR NAHI. Foran dekhein.'}</div>
      <div className="stmt"><Box title="Hamare paas aur lena hai" rows={d.assets} total={d.totals.assets} /><Box title="Hum ne dena hai" rows={d.liabilities} total={d.totals.liabilities} /><Box title="Apna hissa" rows={[...d.equity, { code: 'profit', name: d.profit < 0 ? 'Ab tak ka nuqsan' : 'Ab tak ka munafa', amount: d.profit }]} total={d.totals.equity} /></div>
      <div className="card"><h3 style={{ marginTop: 0 }}>Is mahine ka cash</h3><div className="row between" style={{ padding: '6px 0' }}><span>Mahine ke shuru mein</span><b>{money(d.cash.opening)}</b></div>
        {d.cash.flow.map((x) => <div key={x.kind} className="row between" style={{ padding: '6px 0' }}><span>{KIND[x.kind] ?? x.kind.replace(/_/g, ' ')}</span><b>{money(x.in - x.out)}</b></div>)}
        <div className="row between" style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}><b>{m === now ? 'Abhi tak' : 'Mahine ke aakhir mein'}</b><b>{money(d.cash.closing)}</b></div></div>
      <p className="muted">Yeh sirf woh raqam hai jo system mein likhi gayi hai. Jo cash dukaan ne khud liya, woh dukaan ka hai aur yahan nahi aata, sirf us ka commission aata hai.</p></>}
    <Controls flags={['balance_sheet']} /></div>;
}
