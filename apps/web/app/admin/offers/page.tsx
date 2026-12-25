'use client';
// The five features that cost the owner money. Each one shows what it does, asks for the amounts, and can be switched on only when they are written.
import Link from '@/components/Link';
import { api } from '@/lib/api';
import { Msg, useApi } from '@/components/ui';
import { Toggle, useSave } from '@/components/admin';
import { SettingField, type Setting } from '@/components/SettingField';
import { Icon } from '@/components/icons';
import { nameOf, SWITCH, type Flag } from '@/lib/switches';

const PAID: { key: string; icon: string; color: string; note: string; items: [string, string, string][] }[] = [
  { key: 'loyalty_program', icon: 'star', color: '#FFD12E', note: 'Order pohanchne par gahak ko coins, jo agle order mein kam karwata hai. Order wapas ho to coins bhi wapas. Kharcha aap ka.', items: [['loyalty.coins_per_100', 'Har Rs 100 par kitne coins', 'Pohanche hue order par'], ['loyalty.coin_value', 'Aik coin kitne rupay ka', 'Jaise 1'], ['loyalty.max_percent', 'Order ka zyada se zyada kitna hissa', 'Coins se itna hi kam ho sakta hai']] },
  { key: 'referral_system', icon: 'user', color: '#BDF0D2', note: 'Gahak apna code dost ko bhejta hai. Dost ka pehla order pohanche to coupon milta hai. Aik hi mobile number wale do account ka inaam nahi banta.', items: [['referral.reward_inviter', 'Lane wale ka coupon', ''], ['referral.reward_friend', 'Naye dost ka coupon', '0 = kuch nahi'], ['referral.max_per_month', 'Aik gahak ke mahine mein kitne dost', '']] },
  { key: 'late_credit', icon: 'truck', color: '#FFC3DC', note: 'Bataye hue waqt se der ho to gahak ko agle order ka coupon.', items: [['late.amount', 'Coupon kitne ka', ''], ['late.grace_minutes', 'Kitni der maaf (minute)', 'Is ke baad der gini jayegi'], ['late.paid_by', 'Kharcha kis ka', 'Dukaan ka ho to coupon sirf usi dukaan par chalega']] },
  { key: 'price_protection', icon: 'tag', color: '#C6E6FF', note: 'Kharidne ke baad wahi cheez sasti ho jaye to farq ka coupon, aik dafa.', items: [['price_protect.days', 'Kitne din tak', 'Pohanchne ke baad'], ['price_protect.max_amount', 'Zyada se zyada farq', 'Aik cheez par'], ['price_protect.paid_by', 'Kharcha kis ka', '']] },
  { key: 'one_trip', icon: 'pin', color: '#D9CCFF', note: 'Aik order mein kai dukaanein hon to Zahi rider aik hi chakkar mein sab le aata hai. Pehli dukaan ki poori fees, baqi ki kam.', items: [['delivery.one_trip_extra_shop', 'Har agli dukaan ki fees', '0 = muft']] }];
const FREE = ['collect_coupons', 'bundle_deals', 'upcoming_sales', 'free_delivery_bar', 'follow_shops', 'similar_items', 'price_alerts', 'bulk_requests', 'money_back_promise', 'verified_badge', 'warranty_info', 'pta_badge', 'used_items', 'brand_price_filter', 'spec_table'];
export default function OffersAdmin() {
  const fs = useApi<{ features: (Flag & { needs: string[] | null })[] }>('/admin/features'), st = useApi<{ settings: Setting[] }>('/admin/settings'), save = useSave(), reload = () => { fs.reload(); st.reload(); };
  const flag = (k: string) => fs.data?.features.find((f) => f.key === k), set = (k: string) => st.data?.settings.find((s) => s.key === k);
  const flip = (f: Flag) => save.run(() => api(`/admin/features/${f.key}`, { method: 'PUT', body: { enabled: !f.enabled, force: true, reason: 'Offers page' } }), `${nameOf(f)}: ${f.enabled ? 'Off' : 'On'}`, reload);
  return <div className="stack switches"><h1>Offer aur inaam</h1>{save.dialog}<Msg error={fs.error ?? st.error} />
    <p className="muted">Yeh paanch cheezein paisa kharch karwati hain, is liye Off hain. Pehle raqam likhein, phir On karein.</p>
    {fs.data && st.data && PAID.map((g) => { const f = flag(g.key); if (!f) return null; const open = (f.needs ?? []).filter((k) => { const v = set(k)?.value; return v === null || v === undefined || v === ''; }), needs = f.depends_on.map(flag).filter((d): d is NonNullable<typeof d> => !!d && !d.enabled);
      return <section key={g.key} className="swgroup"><header style={{ background: g.color }}><Icon name={g.icon} size={26} /><div><h2>{nameOf(f)}</h2><small>{g.note}</small></div></header><div className="swlist">
        {g.items.map(([k, n, h]) => { const s = set(k); return s && <SettingField key={k + JSON.stringify(s.value)} s={s} name={n} help={h} ph="likhein" save={save} onSaved={reload} />; })}
        <div className="sw"><div className="swrow"><div><b>{f.enabled ? 'Chal raha hai' : 'Band hai'}</b>{!f.enabled && open.length > 0 && <small className="warn">Pehle upar ki raqam likhein ({open.length} baqi)</small>}{!f.enabled && !open.length && needs.length > 0 && <small className="warn">Pehle yeh On karein: {needs.map(nameOf).join(', ')}</small>}</div>
          <Toggle on={f.enabled} label={nameOf(f)} disabled={save.busy || (!f.enabled && (open.length > 0 || needs.length > 0))} onClick={() => flip(f)} /></div></div></div></section>; })}
    {fs.data && <section className="swgroup"><header><div><h2>Muft wali sahulatein</h2><small>In par aap ka koi kharcha nahi. Coupon aur deal ka kharcha dukaan uthati hai.</small></div></header><div className="swlist">{FREE.map((k) => { const f = flag(k); return f && <div key={k} className={`sw${f.enabled ? '' : ' off'}`}><div className="swrow"><div><b>{nameOf(f)}</b><small>{SWITCH[k]?.[2] && `Off karne par: ${SWITCH[k][2]}`}</small></div><Toggle on={f.enabled} label={nameOf(f)} disabled={save.busy} onClick={() => flip(f)} /></div></div>; })}</div></section>}
    <p className="muted">Coupon banane ke liye <Link href="/admin/coupons">Coupons</Link>. Kis category mein warranty, PTA ya brand ho, yeh <Link href="/admin/categories">Categories</Link> mein.</p></div>;
}
