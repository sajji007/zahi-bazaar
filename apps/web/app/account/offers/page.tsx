'use client';
import { useEffect, useState } from 'react';
import { isLoggedIn, rs } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { Empty, Msg, useApi } from '@/components/ui';
import { Icon } from '@/components/icons';
import { CouponTicket, type Coupon } from '@/components/Offers';

type D = { mine: Coupon[]; open: Coupon[]; coins: { value: number; per100: number; most: number; balance: number; history: { delta: number; reason: string; created_at: string }[] } | null; friend: { code: string; forMe: number; forFriend: number; invited: number; rewarded: number } | null };
const WHY: Record<string, [string, string]> = { order: ['For an order', 'آرڈر پر ملے'], spent: ['Used on an order', 'آرڈر میں لگائے'], order_undone: ['Back from a cancelled order', 'منسوخ آرڈر سے واپس'], refund_earned: ['Taken back, item returned', 'واپسی پر کٹے'], refund_used: ['Back from a return', 'واپسی پر لوٹے'] };
const FROM: Record<string, [string, string]> = { late: ['Your order was late', 'آرڈر دیر سے پہنچا'], price: ['The price fell after you bought', 'خریدنے کے بعد قیمت گری'], friend: ['Bring a friend', 'دوست کا انعام'], bulk: ['The price you agreed with the shop', 'دکان سے طے شدہ ریٹ'] };
export default function Offers() {
  const { locale, t } = useI18n(), ur = locale === 'ur', [authed, setAuthed] = useState<boolean | null>(null), [copied, setCopied] = useState(false); useEffect(() => setAuthed(isLoggedIn()), []);
  const l = useApi<D>(authed ? '/offers/mine' : null, [authed]), d = l.data, i = ur ? 1 : 0;
  if (authed === false) return <Empty icon="tag" text={ur ? 'اپنے کوپن دیکھنے کے لیے لاگ ان کریں۔' : 'Log in to see your coupons.'} href="/login?next=/account/offers" action={t('login')} />;
  const link = d?.friend ? `${location.origin}/register?ref=${d.friend.code}` : '';
  const share = async () => { const text = ur ? 'زاہی بازار پر میری طرف سے آئیں' : 'Join me on Zahi Bazaar'; if (navigator.share) await navigator.share({ text, url: link }).catch(() => {}); else { await navigator.clipboard?.writeText(link); setCopied(true); } };
  return <div className="stack narrow"><h1>{ur ? 'کوپن اور آفر' : 'Coupons and offers'}</h1><Msg error={l.error} />
    {d?.coins && <div className="card coinbox"><div><small>{ur ? 'میرے کوائن' : 'My coins'}</small><b>{d.coins.balance}</b><small>= {rs(d.coins.balance * d.coins.value)}</small></div>
      <p>{ur ? `ہر 100 روپے کے آرڈر پر ${d.coins.per100} کوائن۔ آرڈر میں کارٹ کے صفحے پر لگائیں۔` : `${d.coins.per100} coin${d.coins.per100 > 1 ? 's' : ''} for every Rs 100 you order. Use them in the cart.`}</p>
      {d.coins.history.length > 0 && <details><summary>{ur ? 'حساب' : 'History'}</summary>{d.coins.history.map((h, k) => <div key={k} className="row between addr"><span>{WHY[h.reason]?.[i] ?? h.reason}<small>{new Date(h.created_at).toLocaleDateString(ur ? 'ur-PK' : 'en-PK')}</small></span><b dir="ltr">{h.delta > 0 ? '+' : ''}{h.delta}</b></div>)}</details>}</div>}
    {d?.friend && <div className="card stack"><h2>{ur ? 'دوست کو لائیں' : 'Bring a friend'}</h2><p>{ur ? `دوست کا پہلا آرڈر پہنچے تو آپ کو ${rs(d.friend.forMe)}${d.friend.forFriend ? ` اور اسے ${rs(d.friend.forFriend)}` : ''} کا کوپن۔` : `When your friend's first order has arrived, you get a ${rs(d.friend.forMe)} coupon${d.friend.forFriend ? ` and your friend ${rs(d.friend.forFriend)}` : ''}.`}</p>
      <div className="row between"><b className="refcode" dir="ltr">{d.friend.code}</b><button className="btn" onClick={share}><Icon name="send" size={18} /> {copied ? (ur ? 'لنک کاپی ہو گیا' : 'Link copied') : (ur ? 'لنک بھیجیں' : 'Send the link')}</button></div>
      {d.friend.invited > 0 && <small>{ur ? `${d.friend.invited} دوست آئے، ${d.friend.rewarded} کا انعام ملا` : `${d.friend.invited} joined, ${d.friend.rewarded} rewarded`}</small>}</div>}
    {d && <section className="stack"><h2>{ur ? 'میرے کوپن' : 'My coupons'}</h2>{d.mine.length ? <><p className="muted">{ur ? 'سب سے اچھا کوپن کارٹ میں خود لگ جاتا ہے۔' : 'The cart takes the best one by itself.'}</p><div className="tickets col">{d.mine.map((c) => <div key={c.id}>{FROM[c.source] && <small className="muted">{FROM[c.source][i]}</small>}<CouponTicket c={c} use /></div>)}</div></> : <p className="muted">{ur ? 'ابھی کوئی کوپن نہیں۔' : 'You have no coupons yet.'}</p>}</section>}
    {d && d.open.length > 0 && <section className="stack"><h2>{ur ? 'یہ بھی لے سکتے ہیں' : 'You can collect these'}</h2><div className="tickets col">{d.open.map((c) => <CouponTicket key={c.id} c={c} onDone={l.reload} />)}</div></section>}</div>;
}
