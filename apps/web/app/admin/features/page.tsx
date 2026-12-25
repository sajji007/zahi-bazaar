'use client';
// Every module of the marketplace with its own switch, in the owner's words. The server keeps to these switches; they do not only hide a button.
import Link from '@/components/Link';
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { Msg, useApi } from '@/components/ui';
import { Toggle, useSave } from '@/components/admin';
import { Icon } from '@/components/icons';
import { GROUPS, groupOf, healthCheck, nameOf, offText, type Flag } from '@/lib/switches';

const PLATFORMS: [string, string][] = [['web', 'Website'], ['android', 'App']];   // the app sends "android", the website "web"

export default function Switches() {
  const { data, error, reload } = useApi<{ features: Flag[] }>('/admin/features'), cities = useApi<{ cities: { id: string; name_en: string }[] }>('/admin/cities');
  const [q, setQ] = useState(''), [show, setShow] = useState<'all' | 'on' | 'off'>('all'), [group, setGroup] = useState(''), [more, setMore] = useState<string | null>(null), save = useSave();
  useEffect(() => { const w = new URLSearchParams(window.location.search).get('q'); if (w) setQ(w); }, []);
  const all = useMemo(() => data?.features ?? [], [data]), built = all.filter((f) => !f.not_built), waiting = all.filter((f) => f.not_built), tips = healthCheck(all);
  const by = (k: string) => all.find((x) => x.key === k);
  const set = (f: Flag, enabled: boolean | null, scope = 'global', scopeValue?: string) => {
    const stops = f.dependents.map(by).filter((d): d is Flag => !!d?.enabled), global = scope === 'global';
    if (global && f.key === 'maintenance_mode' && enabled && !confirm('Dukaan band ho jayegi: koi gahak order nahi kar sakega jab tak aap yeh switch wapas Off na karein. Band karein?')) return;
    if (global && enabled === false && (stops.length || ['cod', 'customer_registration', 'local_marketplace', 'show_cart_button'].includes(f.key))
      && !confirm(`"${nameOf(f)}" band karein?\n\n${offText(f)}.${stops.length ? `\nIs ke sath yeh bhi rukega: ${stops.map(nameOf).join(', ')}.` : ''}\n\nPurane orders aur hisab par koi asar nahi hoga.`)) return;
    save.run(() => api(`/admin/features/${f.key}`, { method: 'PUT', body: { enabled, scope, scopeValue, force: stops.length > 0, reason: 'On/Off switches' } }),
      `${nameOf(f)}: ${enabled === null ? 'badal diya' : enabled ? 'On' : 'Off'}. Aik minute mein website aur app par bhi.`, reload);
  };
  const seen = built.filter((f) => (show === 'all' || f.enabled === (show === 'on')) && (!group || groupOf(f) === group) && `${nameOf(f)} ${f.name_en} ${f.name_ur} ${f.key} ${offText(f)}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="stack switches">
      <h1>On/Off switches</h1>{save.dialog}
      <Msg error={error} />
      {tips.length > 0 && <div className="tips">{tips.map((t) => { const f = by(t.fix ?? ''); return <div key={t.text} className={`tip ${t.bad ? 'bad' : ''}`}><Icon name={t.bad ? 'bolt' : 'bell'} /><span>{t.text}</span>{f && <button type="button" className="btn sm" disabled={save.busy} onClick={() => set(f, !f.enabled)}>Theek karein</button>}</div>; })}</div>}
      {data && !tips.length && <div className="tip good"><Icon name="check" /><span>Sab theek hai: gahak order kar sakte hain aur aap ko khabar milti hai.</span></div>}
      <div className="swbar"><input type="search" className="bigsearch" aria-label="Switch talash karein" placeholder="Talash karein, jaise chat ya delivery" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg" role="group" aria-label="Kaun se switch">{([['all', `Tamam ${built.length}`], ['on', `On ${built.filter((f) => f.enabled).length}`], ['off', `Off ${built.filter((f) => !f.enabled).length}`]] as const).map(([k, l]) => <button key={k} type="button" className={show === k ? 'on' : ''} aria-pressed={show === k} onClick={() => setShow(k)}>{l}</button>)}</div></div>
      <div className="chips scroll">{[{ key: '', title: 'Sab hisse' }, ...GROUPS].map((g) => <button key={g.key} type="button" className={`chip${group === g.key ? ' on' : ''}`} onClick={() => setGroup(g.key)}>{g.title}</button>)}</div>
      {GROUPS.map((g) => { const list = seen.filter((f) => groupOf(f) === g.key); return list.length > 0 && (
        <section key={g.key} className="swgroup"><header style={{ background: g.color, color: g.key === 'alerts' ? '#fff' : '#14121F' }}><Icon name={g.icon} size={26} /><div><h2>{g.title}</h2><small>{g.note}</small></div></header>
          <div className="swlist">{list.map((f) => { const extra = f.allowed_scopes.includes('platform') || f.allowed_scopes.includes('city'), open = more === f.key, partly = f.overrides.length > 0, needs = f.depends_on.map(by).filter((d): d is Flag => !!d && !d.enabled);
            return <div key={f.key} className={`sw${f.enabled ? '' : ' off'}`}><div className="swrow">
              <div><b>{nameOf(f)}</b>{f.name_ur && <span dir="rtl" className="swur">{f.name_ur}</span>}<small>{f.enabled ? (f.key === 'maintenance_mode' ? 'On hai: dukaan band hai' : offText(f) && `Off karne par: ${offText(f)}`) : f.key === 'maintenance_mode' ? 'On karne par: koi gahak order nahi kar sakega' : offText(f) || 'Abhi band hai'}</small>
                {needs.length > 0 && !f.enabled && <small className="warn">Pehle yeh on karein: {needs.map(nameOf).join(', ')}</small>}
                {f.needs && !f.enabled && <Link href="/admin/offers" className="swmore">Raqam likh kar yahan se On karein</Link>}
                {extra && <button type="button" className="swmore" aria-expanded={open} onClick={() => setMore(open ? null : f.key)}>{partly ? `Kahin alag set hai (${f.overrides.length})` : 'Website, app ya sheher ke liye alag'}</button>}</div>
              <Toggle on={f.enabled} label={nameOf(f)} disabled={save.busy || (needs.length > 0 && !f.enabled)} onClick={() => set(f, !f.enabled)} /></div>
              {open && <div className="swextra">
                {f.allowed_scopes.includes('platform') && PLATFORMS.map(([pl, label]) => { const isOn = f.enabled && !f.overrides.some((o) => o.scope_type === 'platform' && o.scope_value === pl && !o.enabled); return <div key={pl} className="swrow"><span>{label}</span><Toggle on={isOn} label={`${nameOf(f)}: ${label}`} disabled={save.busy || !f.enabled} onClick={() => set(f, isOn ? false : null, 'platform', pl)} /></div>; })}
                {f.overrides.filter((o) => o.scope_type !== 'platform').map((o) => <div key={o.scope_type + o.scope_value} className="swrow"><span>{o.label}: <b>{o.enabled ? 'On' : 'Off'}</b></span>{o.scope_type === 'city' && <button type="button" className="btn ghost sm" disabled={save.busy} onClick={() => set(f, null, 'city', o.scope_value)}>Aam halat par</button>}</div>)}
                {f.allowed_scopes.includes('city') && <select aria-label={`${nameOf(f)}: aik sheher ke liye alag`} value="" onChange={(e) => { const [cid, v] = e.target.value.split('|'); if (cid) set(f, v === 'on', 'city', cid); }}><option value="">Aik sheher ke liye alag…</option>
                  {cities.data?.cities.flatMap((c) => [<option key={`${c.id}on`} value={`${c.id}|on`}>{c.name_en}: On</option>, <option key={`${c.id}off`} value={`${c.id}|off`}>{c.name_en}: Off</option>])}</select>}</div>}
            </div>; })}</div></section>); })}
      {data && !seen.length && <p className="muted">Is naam ka koi switch nahi mila.</p>}
      {waiting.length > 0 && !q && !group && show === 'all' && <details className="later"><summary>Aage aane wale ({waiting.length})</summary>{waiting.map((f) => <div key={f.key}><b>{nameOf(f)}</b><small>{f.key === 'guest_checkout' ? 'Aap ka pakka usool: order sirf account ke sath. Is liye yeh band rehta hai.' : LATER[f.key] ?? f.not_built}</small></div>)}</details>}
    </div>
  );
}
const LATER: Record<string, string> = {
  online_payments: 'JazzCash, Easypaisa ya card company ka business account chahiye.',
  sponsored_products: 'Pehle aap is ki qeemat batayein.', product_videos: 'Video rakhne ki jagah ke paise lagte hain.', franchise_features: 'Franchise ke usool abhi tay nahi.', future_integrations: 'Abhi jorne ke liye kuch nahi.' };
