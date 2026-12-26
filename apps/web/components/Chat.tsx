'use client';
// Chat between a customer and a shop: the list, and one conversation. The same parts serve both sides.
import Link from '@/components/Link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, mediaUrl } from '@/lib/api';
import { Icon } from './icons';
import { Empty, Msg, useAction } from './ui';

type Row = { id: string; name: string; logo_key?: string | null; last_text: string; last_at: string; unread: number; blocked: boolean };
type M = { id: number | string; from_shop: boolean; body: string; created_at: string; product_slug?: string | null; title_en?: string | null; title_ur?: string | null; product_image?: string | null };
type Room = { messages: M[]; shop: boolean; blocked: boolean; blockedByMe: boolean; name: string; storeSlug: string };
const when = (s: string, ur: boolean) => { const d = new Date(s), today = d.toDateString() === new Date().toDateString(); return d.toLocaleString(ur ? 'ur-PK' : 'en-PK', today ? { hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short' }); };
/** Runs now and then every few seconds, only while the page is in front. */
function useTick(fn: () => void, ms: number) { useEffect(() => { fn(); const t = setInterval(() => { if (!document.hidden) fn(); }, ms); return () => clearInterval(t); }, [fn, ms]); }

export function ChatList({ sellerId, ur, onOpen }: { sellerId?: string; ur: boolean; onOpen: (id: string) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null), [err, setErr] = useState<string | null>(null);
  useTick(useCallback(() => { api<{ chats: Row[] }>(`/chats${sellerId ? `?sellerId=${sellerId}` : ''}`).then((r) => { setRows(r.chats); setErr(null); }).catch((e: Error) => setErr(e.message)); }, [sellerId]), 15000);
  if (err) return <Msg error={err} />;
  if (!rows) return <div className="card ghostcard" style={{ minHeight: 90 }} />;
  if (!rows.length) return sellerId ? <Empty icon="chat" text={ur ? 'ابھی کسی خریدار نے پیغام نہیں بھیجا' : 'No customer has written yet'} />
    : <Empty icon="chat" text={ur ? 'کسی چیز پر “دکان سے پوچھیں” دبائیں، بات یہاں آ جائے گی' : 'Press “Ask the shop” on any item and the conversation appears here'} href="/" action={ur ? 'خریداری شروع کریں' : 'Start shopping'} />;
  return <div className="card menu chatlist">{rows.map((c) => <button key={c.id} type="button" className="mrow" onClick={() => onOpen(c.id)}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <span className="shoplogo" aria-hidden>{c.logo_key ? <img src={mediaUrl(c.logo_key)} alt="" /> : c.name.replace(/^Demo\s+/i, '').slice(0, 1).toUpperCase()}</span>
    <span className="chatwho"><b>{c.name}</b><small dir="auto">{c.last_text}</small></span><span className="chatend"><small>{when(c.last_at, ur)}</small>{c.unread > 0 && <b>{c.unread}</b>}</span></button>)}</div>;
}

const ASK = { en: ['Is this available?', 'How long will delivery take?', 'Can the price be lower?'], ur: ['کیا یہ موجود ہے؟', 'کب تک پہنچے گا؟', 'قیمت کم ہو سکتی ہے؟'] };
const REPLY = { en: ['Yes, it is available.', 'It will reach you today.', 'Sorry, it has finished.'], ur: ['جی، موجود ہے۔', 'آج ہی پہنچ جائے گا۔', 'معذرت، ختم ہو گیا ہے۔'] };

export function ChatRoom({ id, ur, onBack, about }: { id: string; ur: boolean; onBack: () => void; about?: { slug: string; title: string } | null }) {
  const [room, setRoom] = useState<Room | null>(null), [text, setText] = useState(''), [item, setItem] = useState(about ?? null), act = useAction(), box = useRef<HTMLDivElement>(null), last = useRef(0);
  const add = useCallback((r: Room) => { const n = r.messages.length ? Number(r.messages[r.messages.length - 1].id) : 0; last.current = Math.max(last.current, n);
    setRoom((o) => ({ ...r, messages: [...(o?.messages ?? []), ...r.messages.filter((m) => !o?.messages.some((x) => String(x.id) === String(m.id)))] })); }, []);
  const [err, setErr] = useState<string | null>(null);
  useTick(useCallback(() => { api<Room>(`/chats/${id}?after=${last.current}`).then((r) => { add(r); setErr(null); }).catch((e: Error) => setErr(e.message)); }, [id, add]), 4000);
  const n = room?.messages.length ?? 0;
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight }); }, [n]);
  if (!room) return err ? <Msg error={err} /> : <div className="card ghostcard" />;
  const send = (t: string) => { const w = t.trim(); if (!w) return; act.run(() => api<{ message: M }>(`/chats/${id}`, { method: 'POST', body: { body: w, productSlug: item?.slug } })).then((r) => {
    if (!r) return; setText(''); add({ ...room, messages: [{ ...r.message, product_slug: item?.slug, title_en: item?.title, title_ur: item?.title }] }); setItem(null); }); };
  const mine = (m: M) => m.from_shop === room.shop, quick = room.shop ? REPLY[ur ? 'ur' : 'en'] : ASK[ur ? 'ur' : 'en'];
  const showQuick = !text && (room.shop ? n > 0 && !mine(room.messages[n - 1]) : n === 0);
  const block = (on: boolean) => { if (on && !room.shop && !window.confirm(ur ? 'اس دکان کو بلاک کریں؟ یہ آپ کو چیٹ میں پیغام نہیں بھیج سکے گی۔ آپ کے آرڈر چلتے رہیں گے۔' : 'Block this shop? It can no longer write to you in the chat. Your orders go on as before.')) return;
    act.run(() => api<{ blocked: boolean; blockedByMe: boolean }>(`/chats/${id}/block`, { method: 'POST', body: { blocked: on } })).then((r) => { if (r) setRoom((o) => o && { ...o, ...r }); }); };
  return <section className="card chatroom">
    <header><button type="button" className="chatback" onClick={onBack} aria-label={ur ? 'واپس' : 'Back'}><Icon name="back" /></button><b>{room.name}</b>
      {room.shop ? <button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => block(!room.blockedByMe)}>{room.blockedByMe ? (ur ? 'کھولیں' : 'Open again') : (ur ? 'بند کریں' : 'Close')}</button>
        : <><Link className="chatback" href="/support" aria-label={ur ? 'شکایت کریں' : 'Report a problem'} title={ur ? 'شکایت کریں' : 'Report a problem'}><Icon name="help" /></Link><button type="button" className="btn ghost sm" disabled={act.busy} onClick={() => block(!room.blockedByMe)}>{room.blockedByMe ? (ur ? 'بلاک ختم' : 'Unblock') : (ur ? 'بلاک کریں' : 'Block')}</button><Link className="btn ghost sm" href={`/store/${room.storeSlug}`}>{ur ? 'دکان' : 'Shop'}</Link></>}</header>
    <div className="chatlog" ref={box} aria-live="polite">{n === 0 && <p className="muted">{ur ? 'سوال لکھیں، دکان جواب دے گی۔ پیسے یا کوڈ کبھی چیٹ پر نہ دیں۔' : 'Write your question and the shop will answer. Never send money or codes in chat.'}</p>}
      {room.messages.map((m) => <div key={m.id} className={`bub${mine(m) ? ' me' : ''}`}>
        {m.product_slug && <Link href={`/p/${m.product_slug}`} className="bubitem">{m.product_image && /* eslint-disable-next-line @next/next/no-img-element */ <img src={mediaUrl(m.product_image)} alt="" />}<span>{(ur && m.title_ur) || m.title_en}</span></Link>}
        <div dir="auto">{m.body}</div><small>{when(m.created_at, ur)}</small></div>)}</div>
    {room.blocked ? <p className="muted chatoff">{room.blockedByMe ? (room.shop ? (ur ? 'آپ نے یہ بات چیت بند کی ہے۔' : 'You closed this conversation.') : (ur ? 'آپ نے اس دکان کو بلاک کیا ہے۔ یہ آپ کو پیغام نہیں بھیج سکتی۔' : 'You blocked this shop. It cannot write to you.'))
      : room.shop ? (ur ? 'خریدار نے یہ بات چیت بند کر دی ہے۔' : 'The customer has closed this conversation.') : (ur ? 'دکان نے یہ بات چیت بند کر دی ہے۔' : 'The shop has closed this conversation.')}</p> : <>
      {showQuick && <div className="chips scroll chatquick">{quick.map((q) => <button key={q} type="button" className="chip" disabled={act.busy} onClick={() => send(q)}>{q}</button>)}</div>}
      {item && <div className="chatabout"><span><small>{ur ? 'اس چیز کے بارے میں' : 'About'}</small><b>{item.title}</b></span><button type="button" onClick={() => setItem(null)} aria-label={ur ? 'ہٹائیں' : 'Remove'}>×</button></div>}
      <form onSubmit={(e) => { e.preventDefault(); send(text); }}><input value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} dir="auto" placeholder={ur ? 'پیغام لکھیں' : 'Write a message'} aria-label={ur ? 'پیغام' : 'Message'} />
        <button className="btn" disabled={act.busy || !text.trim()} aria-label={ur ? 'بھیجیں' : 'Send'}><Icon name="send" /></button></form></>}
    <Msg error={act.error} />
  </section>;
}
