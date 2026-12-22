'use client';
import { useEffect, useState } from 'react';
import { api, isLoggedIn } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { useSetting } from '@/lib/flags';
import { useSupport } from '@/lib/place';
import { when } from '@/components/form';
import { Empty, Msg, useAction, useApi } from '@/components/ui';

type T = { id: string; ticket_number: string; subject: string; status: string; updated_at: string };
const CAT: [string, string, string][] = [['order', 'My order', 'میرا آرڈر'], ['delivery', 'Delivery', 'ڈیلیوری'], ['refund', 'Money back', 'رقم کی واپسی'], ['seller', 'A shop', 'کوئی دکان'], ['account', 'My account', 'میرا اکاؤنٹ'], ['other', 'Something else', 'کچھ اور']];
const ST: Record<string, [string, string]> = { open: ['Sent', 'بھیج دیا'], assigned: ['We are working on it', 'ہم دیکھ رہے ہیں'], waiting_customer: ['We answered', 'جواب آ گیا'], resolved: ['Solved', 'حل ہو گیا'], closed: ['Closed', 'بند'] };
export default function Support() {
  const { locale, t } = useI18n(), ur = locale === 'ur', k = ur ? 1 : 0; const [authed, setAuthed] = useState<boolean | null>(null); useEffect(() => setAuthed(isLoggedIn()), []);
  const l = useApi<{ tickets: T[] }>(authed ? '/support/tickets' : null, [authed]); const [open, setOpen] = useState<string | null>(null);
  const one = useApi<{ ticket: T; messages: { id: string; mine: boolean; body: string; created_at: string }[] }>(open ? `/support/tickets/${open}` : null, [open]);
  const orders = useApi<{ orders: { id: string; order_number: string }[] }>(authed ? '/orders?limit=20' : null, [authed]);
  const [f, setF] = useState({ category: 'order', orderId: '', subject: '', message: '' }), [msg, setMsg] = useState(''); const act = useAction(); const wa = useSupport(), phone = useSetting<string>('general.support_phone');
  const direct = (wa || phone) && <div className="row">{wa && <a className="btn ghost" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>}{phone && <a className="btn ghost" href={`tel:${phone}`} dir="ltr">{phone}</a>}</div>;
  if (authed === false) return <div className="stack"><Empty icon="chat" text={ur ? 'شکایت لکھنے کے لیے لاگ ان کریں۔' : 'Log in to write to us.'} href="/login?next=/support" action={t('login')} />{direct}</div>;
  return <div className="stack narrow"><h1>{ur ? 'مدد' : 'Help'}</h1>{direct}<Msg error={l.error ?? act.error} ok={act.ok} />
    {open && one.data ? <div className="card stack"><div className="row between"><b>{one.data.ticket.subject}</b><button className="btn ghost sm" onClick={() => { setOpen(null); l.reload(); }}>{ur ? 'بند کریں' : 'Close'}</button></div>
      {one.data.messages.map((m) => <div key={m.id} className={`msgline${m.mine ? ' us' : ''}`}><small>{m.mine ? (ur ? 'آپ' : 'You') : 'Zahi Bazaar'} · {when(m.created_at)}</small>{m.body}</div>)}
      {one.data.ticket.status !== 'closed' && <><textarea aria-label={ur ? 'پیغام' : 'Message'} value={msg} onChange={(e) => setMsg(e.target.value)} /><div><button className="btn" disabled={!msg.trim() || act.busy} onClick={() => act.run(() => api(`/support/tickets/${open}/messages`, { method: 'POST', body: { body: msg } })).then((r) => { if (r) { setMsg(''); one.reload(); } })}>{ur ? 'بھیجیں' : 'Send'}</button></div></>}</div>
    : <><form className="card stack" onSubmit={(e) => { e.preventDefault(); act.run(() => api('/support/tickets', { method: 'POST', body: { category: f.category, subject: f.subject, message: f.message, orderId: f.orderId || undefined } }), ur ? 'آپ کا پیغام مل گیا۔ جواب یہیں آئے گا۔' : 'We got your message. The answer will come here.').then((r) => { if (r) { setF({ ...f, subject: '', message: '', orderId: '' }); l.reload(); } }); }}>
        <label>{ur ? 'کس بارے میں؟' : 'What is it about?'}<select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>{CAT.map((c) => <option key={c[0]} value={c[0]}>{c[k + 1]}</option>)}</select></label>
        {!!orders.data?.orders.length && <label>{ur ? 'آرڈر (اگر ہو)' : 'Order (if any)'}<select value={f.orderId} onChange={(e) => setF({ ...f, orderId: e.target.value })}><option value="">—</option>{orders.data.orders.map((o) => <option key={o.id} value={o.id}>{o.order_number}</option>)}</select></label>}
        <label>{ur ? 'مختصر' : 'In short'}<input required minLength={3} maxLength={150} value={f.subject} onChange={(e) => setF({ ...f, subject: e.target.value })} /></label><label>{ur ? 'پوری بات' : 'Tell us more'}<textarea required minLength={3} value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} /></label><div><button className="btn big" disabled={act.busy}>{ur ? 'بھیجیں' : 'Send'}</button></div></form>
      {!!l.data?.tickets.length && <div className="card menu">{l.data.tickets.map((x) => <button key={x.id} className="mrow" onClick={() => setOpen(x.id)}><span><b>{x.subject}</b><br /><small className="muted">{x.ticket_number}</small></span><small>{ST[x.status]?.[k] ?? x.status}</small></button>)}</div>}</>}</div>;
}
