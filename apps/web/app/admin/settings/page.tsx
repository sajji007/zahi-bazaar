'use client';
// Settings in two parts: "Aasan" has the few that matter, in plain words; "Advanced" has every setting there is.
import Link from '@/components/Link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useApi } from '@/components/ui';
import { useSave } from '@/components/admin';
import { SettingField, type Setting } from '@/components/SettingField';
import { Icon } from '@/components/icons';

const EASY: { title: string; icon: string; color: string; link?: [string, string]; items: [key: string, name: string, help: string][] }[] = [
  { title: 'Gahak aap se kaise baat kare', icon: 'phone', color: '#BDF0D2', items: [
    ['support_whatsapp', 'WhatsApp number', 'Madad ke page par WhatsApp ka button isi number par khulta hai'], ['general.support_phone', 'Phone number', 'Website ke neeche aur raseed par'], ['general.support_email', 'Email', 'Website ke neeche']] },
  { title: 'Zaban', icon: 'globe', color: '#C6E6FF', items: [['general.default_locale', 'Pehli zaban', 'Naya aadmi website isi zaban mein dekhega. Woh khud badal sakta hai']] },
  { title: 'Order', icon: 'cart', color: '#FF7A1F', items: [
    ['marketplace.min_order_value', 'Kam se kam order', 'Is se chhota order nahi hoga. Khali = koi had nahi'], ['payment.cod_max_order_value', 'Nakad par bara order', 'Is se bara order cash par nahi hoga. Khali = koi had nahi'],
    ['marketplace.max_items_per_order', 'Aik order mein kitne adad', 'Is se zyada adad aik sath nahi'], ['seller.accept_minutes', 'Order qabool karne ka aam waqt (minute)', 'Jis category ka apna waqt na ho. 1440 = 1 din, 0 = yaad-dehani nahi'], ['marketplace.summary_hour', 'Raat ka khulasa kitne baje', '0 se 23 tak. 22 = raat 10 baje'], ['marketplace.customer_cancel_until', 'Gahak kab tak cancel kare', '']] },
  { title: 'Delivery', icon: 'truck', color: '#FFD12E', items: [
    ['delivery.default_seller_charge', 'Nayi dukaan ka delivery charge', 'Dukaandar ise apne liye badal sakta hai'], ['delivery.free_delivery_above', 'Itne se upar delivery muft', 'Yeh kharcha aap uthate hain. Khali = band'], ['rider_delivery_charge', 'Zahi rider ka charge', 'Jab Zahi ka rider le kar jaye'],
    ['rider.pay_per_delivery', 'Rider ko fi delivery', 'Har pohanchaye hue parcel par rider ki ujrat'], ['rider.cash_limit', 'Rider ke paas cash ki had', 'Tab chalta hai jab On/Off mein "Rider ke cash ki had" On ho'],
    ['delivery.code_tries', 'Kitne ghalat delivery code', 'Is ke baad order 6 ghante band. Aap khud phir bhi mukammal kar sakte hain']] },
  { title: 'Dukaandar', icon: 'shop', color: '#FFC3DC', link: ['/admin/commission', 'Commission yahan rakhein'], items: [
    ['product.require_moderation', 'Naya saman pehle main dekhoon', 'Off: dukaandar ka saman foran nazar aata hai'], ['seller.commission_free_trial_days', 'Shuru mein commission muft', 'Nayi dukaan se itne din commission nahi'],
    ['payment.cod_stop_after_refused', 'Parcel na lene wale ka cash band', 'Itne parcel wapas karne wala phir cash par order nahi kar sakta. 0 = band'], ['commission.notice_days', 'Naya commission kitne din baad', 'Dukaandar ko itne din pehle khabar'], ['product.min_photos', 'Saman ki kam se kam tasveerein', 'Tab chalta hai jab On/Off mein "Saman ki tasveer zaroori" On ho'], ['seller.failed_flag_count', 'Kitni nakaam delivery par khabar', '30 din mein itni nakaam delivery likhne wali dukaan "Shak wale" mein aati hai'], ['seller.max_shop_photos', 'Dukaan ki kitni tasveerein', 'Dukaan ke page par']] },
  { title: 'Agreement aur qanooni', icon: 'page', color: '#BDF0D2', link: ['/admin/legal', 'Agreement ka text'], items: [
    ['legal.operator_name', 'Agreement mein aap ka naam', 'Shanakhti card ya company ka naam'], ['legal.operator_address', 'Aap ka pata', 'Agreement par chhapta hai'], ['legal.operator_ntn', 'Aap ka NTN', 'Khali = nahi chhapega'], ['seller.docs_keep_days', 'Radd ki hui dukaan ke kaghaz kitne din', 'Phir shanakhti card ki tasveer khud mit jati hai']] },
  { title: 'Google par nazar aana (SEO)', icon: 'search', color: '#C6E6FF', link: ['/admin/features?q=google', 'On/Off yahan'], items: [
    ['seo.home_title', 'Pehle page ka title', 'Google ki neeli line. 60 harf tak behtar'], ['seo.home_description', 'Pehle page ka text', 'Title ke neeche ki lines. 160 harf tak behtar'],
    ['seo.category_title', 'Categories ka title', '{name} ki jagah category ka English naam aata hai, {urdu} ki jagah Urdu naam'], ['seo.category_description', 'Categories ka text', '{name} aur {urdu} yahan bhi chalte hain'],
    ['seo.home_text_en', 'Pehle page ke neeche ka text (English)', 'Har hisse ki pehli line heading hai, do hisson ke beech khali line'], ['seo.home_text_ur', 'Pehle page ke neeche ka text (Urdu)', 'Khali = Urdu text nahi dikhega'],
    ['seo.city_text_en', 'Sheher ke pages ka text (English)', '{name} ki jagah sheher ka English naam, {urdu} ki jagah Urdu naam'], ['seo.city_text_ur', 'Sheher ke pages ka text (Urdu)', 'Categories ka text: Categories > Badlein'],
    ['seo.hidden_shops', 'Google se chhupi dukaanein', 'Dukaan ke pate ka aakhri hissa, jaise test-dukaan. Zyada hon to beech mein comma. Dukaan website par khuli rahti hai']] },
  { title: 'Backup', icon: 'box', color: '#C6E6FF', link: ['/admin/backups', 'Backup dekhein'], items: [['backup.retries', 'Internet tootne par kitni dafa koshish', 'Computer wali app har qadam itni dafa dobara karti hai. 0 = nahi'], ['backup.alert_days', 'Itne din backup na ho to khabar', '0 = khabar nahi']] },
  { title: 'Mera Official Store', icon: 'star', color: '#D9CCFF', link: ['/admin/official-store', 'Naam, logo, banner'], items: [['website.official_home_items', 'Pehle page par mera kitna saman', '0 = sirf dukaan ka naam']] },
];

export default function SettingsCenter() {
  const [tab, setTab] = useState<'easy' | 'all'>('easy'), [section, setSection] = useState(''), [q, setQ] = useState(''), save = useSave();
  const { data, error, reload } = useApi<{ sections: ({ key: string; en: string } | string)[]; settings: Setting[] }>('/admin/settings');
  useEffect(() => { const w = new URLSearchParams(window.location.search).get('q'); if (w) { setQ(w); setTab('all'); } }, []);
  const all = data?.settings ?? [], sections = (data?.sections ?? []).map((s) => typeof s === 'string' ? { key: s, en: s } : s);
  const field = (s: Setting, name?: string, help?: string, full?: boolean) => <SettingField key={s.key + JSON.stringify(s.value)} s={s} name={name} help={help} full={full} save={save} onSaved={reload} />;
  const hit = all.filter((s) => (!section || s.section === section) && `${s.label_en} ${s.label_ur} ${s.help_en} ${s.key}`.toLowerCase().includes(q.trim().toLowerCase()));
  const exportAll = async () => { const r = await api('/admin/settings/export'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(r, null, 2)], { type: 'application/json' })); a.download = 'zahi-bazaar-settings.json'; a.click(); };
  return (
    <div className="stack">
      <div className="row between"><h1>Settings</h1><div className="seg" role="group" aria-label="Kitni settings">{([['easy', 'Aasan'], ['all', `Advanced ${all.length}`]] as const).map(([k, l]) => <button key={k} type="button" className={tab === k ? 'on' : ''} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div></div>
      {save.dialog}<Msg error={error} />
      {tab === 'easy' ? data && EASY.map((g) => <section key={g.title} className="swgroup"><header style={{ background: g.color }}><Icon name={g.icon} size={26} /><div><h2>{g.title}</h2></div>{g.link && <Link className="btn sm" href={g.link[0]}>{g.link[1]}</Link>}</header>
        <div className="swlist">{g.items.map(([k, n, h]) => { const s = all.find((x) => x.key === k); return s && field(s, n, h); })}</div></section>)
      : <><div className="swbar"><input type="search" className="bigsearch" aria-label="Setting talash karein" placeholder="Talash karein" value={q} onChange={(e) => setQ(e.target.value)} /><select aria-label="Hissa" value={section} onChange={(e) => setSection(e.target.value)}><option value="">Tamam hisse</option>{sections.map((s) => <option key={s.key} value={s.key}>{s.en}</option>)}</select></div>
        {sections.map((g) => { const list = hit.filter((s) => s.section === g.key); return list.length > 0 && <section key={g.key} className="swgroup"><header><div><h2>{g.en}</h2></div></header><div className="swlist">{list.map((s) => field(s, undefined, undefined, true))}</div></section>; })}
        {data && !hit.length && <p className="muted">Kuch nahi mila.</p>}
        <p className="muted">Password aur API ki chabiyan yahan nahi hoti, woh server par alag mehfooz hain. <button type="button" className="btn ghost sm" onClick={exportAll}>Tamam settings ki file</button></p></>}
    </div>
  );
}
