'use client';
/** Which news may ring on this person's phones. The list behind the bell keeps everything. */
import { api } from '@/lib/api';
import type { AppName } from '@/lib/inapp';
import { Msg, useAction, useApi } from './ui';

const NAME: Record<string, Record<string, [string, string, string?]>> = {
  admin: { shop_orders: ['Mere store ka naya order', 'Official Store par order aaye'], shop_chat: ['Mere store ki chat', 'Gahak ka sawal'], shop_stock: ['Mere store ka stock kam', 'Koi cheez khatam hone lage'], orders: ['Doosri dukaanon ke orders', 'Bazaar mein kisi bhi dukaan ka order'],
    late_orders: ['Order bina jawab', 'Dukaandar ne waqt par qabool nahi kiya'], summary: ['Roz raat ka khulasa', 'Din bhar ke order, sale, commission'], backup: ['Backup ka masla', 'Backup nahi hua ya purana ho gaya'], reviews: ['Raaye ki shikayat', 'Kisi ne raaye ko ghalat kaha'], system: ['System ka masla', 'Koi kaam baar baar nakaam hua'],
    new_sellers: ['Nayi dukaan ki darkhwast', 'Koi dukaan kholna chahe'], riders: ['Rider ki darkhwast', 'Koi rider banna chahe'], products: ['Saman check karna hai', 'Dukaandar ne naya saman dala'], returns: ['Wapsi', 'Gahak cheez wapas karna chahe'], support: ['Shikayat aur madad', 'Naya paighaam ya appeal'],
    money: ['Commission ki payment', 'Dukaandar ne raqam bheji'], customers: ['Naya gahak', 'Kisi ne account banaya'], seller_changes: ['Dukaan mein tabdeeli', 'Manzoor, band ya dobara khuli'], deletes: ['Kuch hataya gaya', 'Dukaan, saman ya account'], other: ['Baqi khabrein', ''] },
  seller: { orders: ['Naya order', 'Order aaye ya gahak cancel kare', 'Is ke baghair naye order ka pata nahi chalega'], chat: ['Chat', 'Gahak ka sawal'], stock: ['Stock kam', 'Koi cheez khatam hone lage'], products: ['Saman ki manzoori', 'Live hua ya wapas aaya'], money: ['Hisab', 'Commission aur payment'], summary: ['Roz raat ka khulasa', 'Aaj ke order aur sale'], other: ['Dukaan ki khabar', 'Manzoori aur Zahi Bazaar ke paighaam'] },
  rider: { work: ['Naya kaam', 'Koi delivery mile', 'Is ke baghair naye kaam ka pata nahi chalega'], other: ['Baqi khabrein', 'Zahi Bazaar ke paighaam'] },
  customer: { orders: ['Order ki khabar', 'Qabool hua, nikla, pohancha'], chat: ['Dukaan ka jawab', 'Chat ka naya paighaam'], offers: ['Offer aur coupon', 'Qeemat kam, sale, pasand ki dukaan'], other: ['Baqi khabrein', 'Madad, account waghera'] },
};
const UR: Record<string, [string, string]> = { orders: ['آرڈر کی خبر', 'قبول ہوا، نکلا، پہنچا'], chat: ['دکان کا جواب', 'چیٹ کا نیا پیغام'], offers: ['آفر اور کوپن', 'قیمت کم، سیل، پسند کی دکان'], other: ['باقی خبریں', 'مدد، اکاؤنٹ وغیرہ'] };
const EN: Record<string, [string, string]> = { orders: ['Order news', 'Confirmed, on the way, delivered'], chat: ['Replies from shops', 'New chat messages'], offers: ['Offers and coupons', 'Price drops, sales, shops you follow'], other: ['Everything else', 'Help, account and so on'] };

export function RingSettings({ app, ur }: { app: AppName | 'customer'; ur?: boolean }) {
  const q = useApi<{ kinds: { key: string; on: boolean }[] }>(`/notifications/kinds?app=${app}`), act = useAction();
  const flip = (key: string, on: boolean) => { const t = NAME[app][key]?.[2]; if (!on && t && !confirm(`${t}. Phir bhi band karein?`)) return; act.run(() => api('/notifications/kinds', { method: 'PUT', body: { app, key, on } })).then(q.reload); };
  const all = q.data?.kinds ?? [], say = (k: string) => (app === 'customer' ? (ur ? UR : EN)[k] : NAME[app][k]) ?? [k, ''];
  return <div className="stack"><p className="muted">{app !== 'customer' ? 'Jo band karenge us par phone nahi bajega. Khabar ghanti wali list mein phir bhi likhi rahegi. Yeh sirf aap ke liye hai.' : ur ? 'جو بند کریں گے اس پر فون نہیں بجے گا۔ خبر گھنٹی والی فہرست میں رہے گی۔' : 'What you switch off will not ring your phone. It still stays in the list behind the bell.'}</p>
    <Msg error={q.error ?? act.error} />
    <div className="card menu ringlist">{all.map((k) => { const [n, note] = say(k.key); return <div key={k.key} className="mrow"><span><b>{n}</b>{note && <small>{note}</small>}</span>
      <button type="button" role="switch" aria-checked={k.on} aria-label={n} className={`sw2${k.on ? ' on' : ''}`} disabled={act.busy} onClick={() => flip(k.key, !k.on)}><i /><em>{app === 'customer' && !ur ? (k.on ? 'On' : 'Off') : app === 'customer' ? (k.on ? 'آن' : 'آف') : k.on ? 'On' : 'Off'}</em></button></div>; })}</div></div>;
}
