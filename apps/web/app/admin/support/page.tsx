'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { Controls } from '@/components/Controls';
import { askReason } from '@/components/admin';
import { day, None, Tabs, when } from '@/components/form';

type T = { id: string; ticket_number: string; category: string; subject: string; status: string; priority: string; created_at: string };
type One = { ticket: T & { customer: string; customer_phone: string | null; order_number: string | null; assigned_name: string | null }; messages: { id: string; body: string; is_internal: boolean; created_at: string; from_customer: boolean; author: string | null }[] };
type Ap = { id: string; business_name: string; subject: string; message: string; status: string; response: string | null; created_at: string; new_orders_restricted: boolean; restriction_reason: string | null };
type Fr = { id: string; rule: string; severity: string; subject_name: string | null; detail: Record<string, unknown>; status: string; created_at: string };
const TS: Record<string, [string, string]> = { open: ['Naya', 'red'], assigned: ['Kaam ho raha hai', 'orange'], waiting_customer: ['Customer ka intezar', ''], resolved: ['Hal ho gaya', 'green'], closed: ['Band', 'gray'] };
const RULE: Record<string, string> = { order_velocity: 'Ek ghante mein bohat zyada orders', repeated_failed_cod: 'Baar baar cash order wapas', shop_failed_often: 'Dukaan baar baar delivery nakaam likh rahi hai' };
const PR: Record<string, [string, string]> = { urgent: ['Foran', 'red'], high: ['Zaroori', 'orange'], normal: ['Aam', 'gray'], low: ['Baad mein', 'gray'] };
export default function Support() {
  const [tab, setTab] = useState('tickets'); const [status, setStatus] = useState(''); const [open, setOpen] = useState<string | null>(null);
  const l = useApi<{ tickets: T[] }>(`/admin/support/tickets${status ? `?status=${status}` : ''}`, [status]);
  const one = useApi<One>(open ? `/admin/support/tickets/${open}` : null, [open]);
  const ap = useApi<{ appeals: Ap[] }>('/admin/appeals'), fr = useApi<{ flags: Fr[] }>('/admin/fraud-flags');
  const act = useAction(); const [msg, setMsg] = useState('');
  const change = (body: object, ok: string) => act.run(() => api(`/admin/support/tickets/${open}`, { method: 'PUT', body }), ok).then((r) => { if (r) { one.reload(); l.reload(); } });
  const send = (extra: object, ok: string) => act.run(() => api(`/admin/support/tickets/${open}/reply`, { method: 'POST', body: { body: msg, assignToMe: true, ...extra } }), ok).then((r) => { if (r) { setMsg(''); one.reload(); l.reload(); } });
  return <div className="stack"><h1 style={{ margin: 0 }}>Madad aur shikayat</h1>
    <Tabs on={tab} pick={setTab} items={[['tickets', 'Customers', l.data?.tickets.filter((t) => t.status === 'open').length], ['appeals', 'Dukaandaron ki appeal', ap.data?.appeals.filter((a) => a.status === 'open').length], ['fraud', 'Shak wale orders', fr.data?.flags.length]]} />
    <Msg error={act.error ?? (tab === 'tickets' ? l.error : tab === 'appeals' ? ap.error : fr.error)} ok={act.ok} />
    {tab === 'tickets' && <><select aria-label="Status" style={{ maxWidth: 230 }} value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Sab</option>{Object.entries(TS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select>
      {l.data?.tickets.map((t) => <button key={t.id} className="card row between" style={{ width: '100%', textAlign: 'start', cursor: 'pointer', font: 'inherit' }} onClick={() => setOpen(t.id)}><span><b>{t.subject}</b><br /><small className="muted">{t.ticket_number} · {t.category} · {day(t.created_at)}</small></span><span>{['urgent', 'high'].includes(t.priority) && !['resolved', 'closed'].includes(t.status) && <><span className={`badge ${PR[t.priority][1]}`}>{PR[t.priority][0]}</span> </>}<span className={`badge ${TS[t.status]?.[1]}`}>{TS[t.status]?.[0]}</span></span></button>)}
      {l.data && !l.data.tickets.length && <None>Koi shikayat nahi.</None>}
      {open && one.data && <div className="card stack"><div className="row between"><b>{one.data.ticket.subject}</b><button className="btn ghost sm" onClick={() => setOpen(null)}>Band karein</button></div>
        <div className="muted">{one.data.ticket.customer} · {one.data.ticket.customer_phone}{one.data.ticket.order_number ? ` · Order ${one.data.ticket.order_number}` : ''}{one.data.ticket.assigned_name ? ` · ${one.data.ticket.assigned_name} dekh rahe hain` : ''}</div>
        <div className="row"><label className="row" style={{ margin: 0, gap: 8 }}>Ahmiyat<select style={{ width: 140 }} value={one.data.ticket.priority} disabled={act.busy} onChange={(e) => change({ priority: e.target.value }, 'Ahmiyat badal di')}>{Object.entries(PR).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></label>
          {!one.data.ticket.assigned_name && <button className="btn ghost sm" disabled={act.busy} onClick={() => change({ mine: true }, 'Aap ke zimme')}>Main dekhta hoon</button>}{!['resolved', 'closed'].includes(one.data.ticket.status) && <button className="btn ghost sm" disabled={act.busy} onClick={() => change({ status: 'resolved' }, 'Maamla hal')}>Hal ho gaya</button>}</div>
        {one.data.messages.map((m) => <div key={m.id} className={`msgline${m.from_customer ? '' : ' us'}${m.is_internal ? ' note' : ''}`}><small>{m.from_customer ? one.data!.ticket.customer : m.author}{m.is_internal ? ' (sirf staff)' : ''} · {when(m.created_at)}</small>{m.body}</div>)}
        <textarea aria-label="Jawab" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Jawab likhein…" />
        <div className="row"><button className="btn" disabled={!msg.trim() || act.busy} onClick={() => send({ status: 'waiting_customer' }, 'Jawab bhej diya')}>Jawab bhejein</button><button className="btn secondary" disabled={!msg.trim() || act.busy} onClick={() => send({ status: 'resolved' }, 'Jawab gaya, maamla hal')}>Jawab aur hal</button><button className="btn ghost" disabled={!msg.trim() || act.busy} onClick={() => send({ internal: true }, 'Staff note likh liya')}>Sirf staff note</button></div></div>}</>}
    {tab === 'appeals' && <>{ap.data?.appeals.map((a) => <div key={a.id} className="card stack"><div className="row between"><b>{a.business_name}: {a.subject}</b><span className="badge gray">{a.status === 'open' ? 'jawab baqi' : a.status === 'accepted' ? 'maan li' : 'nahi maani'}</span></div><div>{a.message}</div>
      {a.new_orders_restricted && <div className="alert info">Naye orders band hain: {a.restriction_reason}</div>}{a.response && <div className="muted">Jawab: {a.response}</div>}
      {a.status === 'open' && <div className="row"><button className="btn" onClick={() => { const response = prompt('Dukaandar ko jawab'); if (response) act.run(() => api(`/admin/appeals/${a.id}`, { method: 'POST', body: { accept: true, response, liftRestriction: a.new_orders_restricted } }), 'Appeal maan li').then(ap.reload); }}>Maan lein{a.new_orders_restricted ? ' aur orders kholein' : ''}</button>
        <button className="btn ghost red" onClick={() => { const response = askReason('appeal na maan-na'); if (response) act.run(() => api(`/admin/appeals/${a.id}`, { method: 'POST', body: { accept: false, response } }), 'Jawab bhej diya').then(ap.reload); }}>Nahi</button></div>}</div>)}
      {ap.data && !ap.data.appeals.length && <None>Koi appeal nahi.</None>}</>}
    {tab === 'fraud' && <><p className="muted">System sirf ishara deta hai, khud kuch band nahi karta.</p>{fr.data?.flags.map((x) => <div key={x.id} className="card row between"><span><b>{RULE[x.rule] ?? x.rule}</b> <span className={`badge ${x.severity === 'high' ? 'red' : 'orange'}`}>{x.severity === 'high' ? 'zyada' : 'darmiyana'}</span><br /><small className="muted">{x.subject_name ? `${x.subject_name} · ` : ''}{x.detail?.failed ? `30 din mein ${x.detail.failed} nakaam · ` : ''}{when(x.created_at)}</small></span>
      <span className="row"><button className="btn ghost sm" onClick={() => act.run(() => api(`/admin/fraud-flags/${x.id}`, { method: 'POST', body: { status: 'dismissed' } }), 'Theek hai').then(fr.reload)}>Theek hai</button><button className="btn ghost sm red" onClick={() => act.run(() => api(`/admin/fraud-flags/${x.id}`, { method: 'POST', body: { status: 'confirmed' } }), 'Dhoka likh liya').then(fr.reload)}>Dhoka hai</button></span></div>)}
      {fr.data && !fr.data.flags.length && <None>Koi shak wala order nahi.</None>}</>}
    <Controls flags={['ticket_priority', 'shop_failed_watch', 'failed_delivery_notice', 'delivery_code_limit', 'alert_support']} settings={[['seller.failed_flag_count', 'Kitni nakaam delivery par khabar', '30 din mein'], ['delivery.code_tries', 'Kitne ghalat delivery code', 'Is ke baad order 6 ghante band']]} />
  </div>;
}
