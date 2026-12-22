'use client';
// "Return something" on a delivered order: which items, how many, why, and up to 3 photos.
import { useState } from 'react';
import { api, mediaUrl } from '@/lib/api';
import { uploadFile } from '@/lib/upload';
import { Msg, useAction } from './ui';

type Item = { id: string; title_snapshot: string; qty: number; cancelled_qty?: number; returned_qty?: number; returnable?: boolean };
const WHY: [string, string][] = [['Damaged or broken', 'ٹوٹی یا خراب ہے'], ['Not what I ordered', 'یہ وہ چیز نہیں جو منگوائی تھی'], ['Wrong size or colour', 'سائز یا رنگ غلط ہے'], ['Not as described', 'جیسا لکھا تھا ویسا نہیں'], ['Other', 'کوئی اور وجہ']];
export function ReturnBox({ soId, items, ur, onDone }: { soId: string; items: Item[]; ur: boolean; onDone: () => void }) {
  const can = items.filter((i) => i.returnable !== false).map((i) => ({ ...i, max: i.qty - (i.cancelled_qty ?? 0) - (i.returned_qty ?? 0) })).filter((i) => i.max > 0);
  const [open, setOpen] = useState(false), [n, setN] = useState<Record<string, number>>({}), [why, setWhy] = useState(0), [text, setText] = useState(''), [photos, setPhotos] = useState<string[]>([]);
  const act = useAction();
  if (!can.length) return null;
  if (!open) return <button className="btn ghost" onClick={() => { setOpen(true); if (can.length === 1) setN({ [can[0].id]: can[0].max }); }}>{ur ? 'واپس کرنا ہے' : 'Return something'}</button>;
  const picked = can.filter((i) => n[i.id] > 0);
  return <div className="card stack rbox" style={{ width: '100%' }}><b>{ur ? 'کیا واپس کرنا ہے؟' : 'What do you want to return?'}</b>
    {can.map((i) => <div key={i.id} className="row between"><span>{i.title_snapshot}</span><div className="stepper" role="group" aria-label={i.title_snapshot}><button type="button" aria-label="-1" onClick={() => setN({ ...n, [i.id]: Math.max(0, (n[i.id] ?? 0) - 1) })}>−</button><span>{n[i.id] ?? 0}</span><button type="button" aria-label="+1" onClick={() => setN({ ...n, [i.id]: Math.min(i.max, (n[i.id] ?? 0) + 1) })}>+</button></div></div>)}
    <label>{ur ? 'وجہ' : 'Reason'}<select value={why} onChange={(e) => setWhy(Number(e.target.value))}>{WHY.map((w, k) => <option key={k} value={k}>{w[ur ? 1 : 0]}</option>)}</select></label>
    <textarea aria-label={ur ? 'تفصیل' : 'Details'} placeholder={ur ? 'کچھ اور بتانا ہو تو لکھیں' : 'Anything else we should know (optional)'} value={text} onChange={(e) => setText(e.target.value)} />
    <div className="row">{photos.map((k) =>
      // eslint-disable-next-line @next/next/no-img-element
      <img key={k} src={mediaUrl(k)} alt="" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8 }} />)}
      {photos.length < 3 && <label className="btn ghost sm" style={{ margin: 0 }}>{ur ? 'تصویر لگائیں' : 'Add a photo'}<input type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) act.run(async () => { const r = await uploadFile(f, 'review'); setPhotos((p) => [...p, r.key]); }); }} /></label>}</div>
    <div className="row"><button className="btn" disabled={!picked.length || act.busy} onClick={() => act.run(() => api(`/orders/sub/${soId}/returns`, { method: 'POST', body: { reason: WHY[why][0], details: text.trim() || undefined, imageKeys: photos, items: picked.map((i) => ({ orderItemId: i.id, qty: n[i.id] })) } })).then((r) => { if (r) { setOpen(false); onDone(); } })}>{ur ? 'درخواست بھیجیں' : 'Send request'}</button><button className="btn ghost" onClick={() => setOpen(false)}>{ur ? 'رہنے دیں' : 'Cancel'}</button></div><Msg error={act.error} /></div>;
}
const ST: Record<string, [string, string]> = { requested: ['The shop is looking at your return', 'دکان آپ کی واپسی دیکھ رہی ہے'], support_review: ['Zahi Bazaar is deciding on your return', 'زاہی بازار آپ کی واپسی کا فیصلہ کر رہا ہے'], received: ['Return accepted. Your money is on its way.', 'واپسی منظور۔ آپ کی رقم واپس ہو رہی ہے۔'], refunded: ['Your money was paid back', 'آپ کی رقم واپس کر دی گئی'], rejected: ['Your return was not accepted', 'واپسی منظور نہیں ہوئی'] };
export type ReturnInfo = { seller_order_id: string; status: string; reason: string; support_note: string | null; refund_amount: number | null };
export const returnText = (r: ReturnInfo, ur: boolean) => ST[r.status]?.[ur ? 1 : 0] ?? r.status;
