'use client';
import { api } from '@/lib/api';
import { Msg, useAction, useApi } from '@/components/ui';
import { askReason } from '@/components/admin';

type City = { id: string; slug: string; name_en: string; name_ur: string; launch_state: string; is_visible: boolean; checkout_enabled: boolean; seller_registration: boolean };
export default function Cities() {
  const { data, error, reload } = useApi<{ cities: City[] }>('/admin/cities');
  const act = useAction();
  const patch = (c: City, body: Record<string, unknown>) => { const reason = askReason(`change ${c.name_en}`); if (reason) act.run(() => api(`/admin/cities/${c.id}`, { method: 'PATCH', body: { ...body, reason } }), 'Saved').then(reload); };
  return (
    <div className="stack">
      <h1 style={{ margin: 0 }}>Cities</h1>
      <p className="muted">Opening a city for orders is an owner decision. Khairpur Tamewali starts in pilot preparation; Bahawalpur and Hasilpur are “coming soon”.</p>
      <Msg error={error ?? act.error} ok={act.ok} />
      <table><thead><tr><th>City</th><th>Launch state</th><th>Checkout</th><th>Seller registration</th></tr></thead><tbody>
        {data?.cities.map((c) => <tr key={c.id}><td>{c.name_en} <span dir="rtl" className="muted">{c.name_ur}</span></td>
          <td><select value={c.launch_state} onChange={(e) => patch(c, { launchState: e.target.value })}>{['coming_soon', 'pilot_preparation', 'soft_launch', 'active', 'paused'].map((s) => <option key={s}>{s}</option>)}</select></td>
          <td><button className={c.checkout_enabled ? 'btn' : 'btn ghost'} onClick={() => patch(c, { checkoutEnabled: !c.checkout_enabled })}>{c.checkout_enabled ? 'Open' : 'Closed'}</button></td>
          <td><button className={c.seller_registration ? 'btn' : 'btn ghost'} onClick={() => patch(c, { sellerRegistration: !c.seller_registration })}>{c.seller_registration ? 'Open' : 'Closed'}</button></td></tr>)}
      </tbody></table>
    </div>
  );
}
