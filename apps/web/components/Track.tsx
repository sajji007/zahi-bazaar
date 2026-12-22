'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { useI18n } from '@/lib/i18n';
import { guestOrders } from '@/lib/place';
import { Msg, useAction } from '@/components/ui';
import { OrderView, type OrderData } from '@/components/OrderView';

/** Finds an order by its number and the mobile number used for it. With `n` from this device it opens by itself. */
export function Track({ n, fresh }: { n?: string; fresh?: boolean }) {
  const ur = useI18n().locale === 'ur';
  const [f, setF] = useState({ orderNumber: n ?? '', phone: '' });
  const [data, setData] = useState<OrderData | null>(null);
  const act = useAction();
  const { run } = act;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const load = useCallback((q: { orderNumber: string; phone: string }) => { run(async () => setData(await api<OrderData>('/orders/track', { method: 'POST', body: q }))); }, []);
  useEffect(() => { const known = n && guestOrders().find((o) => o.n === n); if (known) { const q = { orderNumber: known.n, phone: known.phone }; setF(q); load(q); } }, [n, load]);
  if (data) return <OrderView data={data} own={false} fresh={fresh} reload={() => load(f)} />;
  return (
    <form className="card stack narrow" onSubmit={(e) => { e.preventDefault(); load(f); }}>
      <h1>{ur ? 'آرڈر ٹریک کریں' : 'Track an order'}</h1>
      <label>{ur ? 'آرڈر نمبر' : 'Order number'}<input dir="ltr" value={f.orderNumber} placeholder="ZB…" onChange={(e) => setF({ ...f, orderNumber: e.target.value })} required /></label>
      <label>{ur ? 'وہی موبائل نمبر جس سے آرڈر کیا' : 'Mobile number used for the order'}<input dir="ltr" inputMode="tel" autoComplete="tel" placeholder="03XX XXXXXXX" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} required /></label>
      <Msg error={act.error} />
      <button className="btn big" disabled={act.busy}>{ur ? 'آرڈر دیکھیں' : 'Show my order'}</button>
    </form>
  );
}
